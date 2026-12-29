-- Comment Strategy counts its week from Sunday to Saturday, like Posting on the dashboard (asked for in a session on
-- 2026-12-29). It was Monday to Sunday. This moves the week the pick limit, the budget, Top comments of the week and
-- the weekly summary run on; nothing else in these functions changes. Buying began on Monday 2026-12-28, so the first
-- week holds the same orders either way.

create function public.comment_week(p_at timestamptz)
returns date language sql stable set search_path = public as $$
  select (p_at at time zone 'America/New_York')::date - extract(dow from p_at at time zone 'America/New_York')::int;
$$;
comment on function public.comment_week(timestamptz) is 'The Sunday, in New York, that starts the week a time falls in. Every Comment Strategy week uses it.';

create or replace function public.comment_strategy_week_used(p_at timestamptz default now(), p_except bigint default null)
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int
    from comment_strategy_checks c
    left join comment_sets s on s.id = c.comment_set_id
   where (c.picked or c.winner_added_at is not null)
     and c.id is distinct from p_except
     and comment_week(c.comments_from) = comment_week(p_at)
     and (s.order_status is not null
       or (coalesce(s.status, 'writing') <> 'skipped' and c.comments_from > now() - interval '24 hours'));
$$;

create or replace function public.comment_strategy_make_room(p_id bigint, p_views int, p_posted timestamptz)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s          comment_strategy_settings%rowtype;
  v_day      date := (p_posted at time zone 'America/New_York')::date;
  v_day_full boolean;
  v_weakest  bigint;
begin
  select * into s from comment_strategy_settings;
  select count(*) >= s.max_picks_per_day into v_day_full
    from comment_strategy_checks
   where picked and id <> p_id and (posted_at at time zone 'America/New_York')::date = v_day;
  if not v_day_full and comment_strategy_week_used(p_posted, p_id) < s.max_picks_per_week then
    return true;
  end if;

  select c.id into v_weakest
    from comment_strategy_checks c
    left join comment_sets st on st.id = c.comment_set_id
   where c.picked and c.override is null and c.winner_added_at is null and c.id <> p_id and c.views < p_views
     and st.order_status is null and coalesce(st.status, 'writing') in ('writing', 'drafted', 'failed')
     and c.comments_from > now() - interval '24 hours'
     and comment_week(c.posted_at) = comment_week(p_posted)
     and (not v_day_full or (c.posted_at at time zone 'America/New_York')::date = v_day)
   order by c.views, c.posted_at
   limit 1;
  if v_weakest is null then
    return false;
  end if;
  perform comment_strategy_retire_set(v_weakest, 'A stronger post took its place.');
  update comment_strategy_checks
     set auto_pick = false, pick_reason = pick_reason || ', but a stronger post took its place', updated_at = now()
   where id = v_weakest;
  return true;
end $$;

create or replace function public.comment_strategy_orders_due()
returns table(set_id uuid, check_id bigint, post_url text, comments text[], week_spent numeric, weekly_budget numeric)
language sql stable set search_path = public as $$
  select s.id, c.id, coalesce(s.post_url, c.permalink),
    (select array_agg(i.text order by i.position) from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply'),
    (select coalesce(sum(s2.order_cost), 0) from comment_sets s2
      where s2.strategy_check_id is not null and s2.order_status = 'placed'
        and (s2.ordered_at at time zone 'America/New_York')::date >= comment_week(now())),
    st.weekly_budget_usd
  from comment_sets s
  join comment_strategy_checks c on c.id = s.strategy_check_id
  cross join comment_strategy_settings st
  where st.buying_on and (c.picked or c.winner_added_at is not null) and s.status = 'approved' and s.order_status is null
    and c.comments_from > now() - interval '24 hours'
  order by coalesce(c.winner_views, c.views) desc;
$$;

create or replace function public.comment_top_weekly(p_weeks int default 5)
returns table(week_start date, place int, item_id uuid, comment text, kind text, likes int, replies int, platform text, content_type text,
  account text, post_url text, post_engagement bigint, post_rank int)
language sql stable set search_path = public as $$
  with posts as (select unnest(set_ids) as set_id, engagement from comment_result_posts(p_weeks * 7 + 14)),
  sets as (
    select s.*, comment_week(s.ordered_at) as wk, e.engagement
    from comment_sets s
    left join lateral (select max(p.engagement) as engagement from posts p where p.set_id = s.id) e on true
    where s.order_status = 'placed'
      and s.ordered_at at time zone 'America/New_York' >= comment_week(now()) - make_interval(weeks => p_weeks - 1)),
  ranked as (select sets.*, case when engagement is not null then (rank() over (partition by wk order by engagement desc nulls last))::int end as prank from sets),
  items as (
    select r.wk, i.id, i.text, i.kind, i.likes, i.replies, r.platform, r.content_type, r.account_handle, r.post_url, r.engagement, r.prank,
      (row_number() over (partition by r.wk order by i.likes desc nulls last, i.replies desc nulls last, r.engagement desc nulls last, i.set_id, i.position))::int as n
    from ranked r join comment_set_items i on i.set_id = r.id
    where i.kind <> 'her_reply' and i.status = 'delivered')
  select wk, n, id, text, kind, likes, replies, platform, content_type, account_handle, post_url, engagement, prank
  from items where n <= 10 order by wk desc, n;
$$;

-- Written out, not comment_week(): the read-only connection may read this view but not call the function.
create or replace view public.v_comment_strategy_weekly
with (security_invoker = true)
as
select (posted_at at time zone 'America/New_York')::date - extract(dow from posted_at at time zone 'America/New_York')::int as week_start,
       phase,
       count(*) filter (where status = 'checked')                                                as posts_checked,
       count(*) filter (where status = 'missed')                                                 as posts_missed,
       count(*) filter (where picked)                                                            as picks,
       count(*) filter (where picked and override = 'added')                                     as picks_added_by_hand,
       count(*) filter (where override = 'removed')                                              as picks_removed_by_hand,
       percentile_cont(0.5) within group (order by views)        filter (where picked)           as picked_first_hour_views,
       percentile_cont(0.5) within group (order by day1_views)   filter (where picked)           as picked_day1_views,
       percentile_cont(0.5) within group (order by week1_views)  filter (where picked)           as picked_week1_views,
       percentile_cont(0.5) within group (order by week1_views)  filter (where not picked and status = 'checked') as other_week1_views,
       sum(week1_comments) filter (where picked)                                                 as picked_week1_comments,
       count(*) filter (where picked and week1_at is not null)                                   as picked_with_week1
  from public.comment_strategy_checks
 where status in ('checked', 'missed')
 group by 1, 2;

comment on column public.comment_strategy_settings.max_picks_per_week is
  'Posts that get comments in a New York week (Sunday to Saturday). max_picks_per_day only keeps one day from using it all.';

revoke all on function public.comment_week(timestamptz), public.comment_strategy_week_used(timestamptz, bigint),
  public.comment_strategy_make_room(bigint, int, timestamptz), public.comment_strategy_orders_due(), public.comment_top_weekly(int)
  from public, anon, authenticated;
grant execute on function public.comment_week(timestamptz), public.comment_strategy_week_used(timestamptz, bigint),
  public.comment_strategy_make_room(bigint, int, timestamptz), public.comment_strategy_orders_due(), public.comment_top_weekly(int)
  to service_role;

select mcp.sync_grants();
