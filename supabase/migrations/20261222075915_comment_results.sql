-- Comment results (asked for on 2026-12-22): Facebook in the delivery check, replies on each placed comment, posts
-- with placed comments against posts of the same content type without, and the week's top comments by likes.

alter table public.comment_set_items add column replies int;
comment on column public.comment_set_items.replies is
  'Replies under this comment at the last delivery check, our own account''s left out on Instagram. Null = not read yet.';
alter table public.comment_sets add column replies_gap int;
comment on column public.comment_sets.replies_gap is
  'Instagram: total comments minus the ones listed, when replies were last read. Reading replies costs 15 credits, so the delivery check reads them again only when this number changes.';

-- What the delivery check (n8n [Comments] Delivery Check, every 2 hours) reads. Replaces comment_sets_to_check, which
-- knew Instagram only and handed a Facebook set its Instagram twin's link. Every 2 hours for 3 days after the order,
-- then once a day to day 7, so likes and replies are a week old when they are compared. A bought set that was never
-- read (Facebook ones from before today) is read when it is under 30 days old.
create function public.comment_sets_to_read()
returns table(set_id uuid, platform text, content_type text, content_id text, account_handle text, post_url text, status text,
  replies_gap int, items jsonb)
language sql stable set search_path = public as $$
  select s.id, s.platform, s.content_type, s.content_id, s.account_handle, coalesce(s.post_url, d.post_url), s.status, s.replies_gap,
    (select jsonb_agg(jsonb_build_object('position', i.position, 'text', i.text, 'kind', i.kind, 'status', i.status) order by i.position)
       from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply')
  from comment_sets s
  left join lateral (
    select pd.post_url from post_deliveries pd
    where pd.source_id = s.content_id and pd.content_type = s.content_type
      and pd.post_url ilike '%' || s.platform || '.com%'
    order by pd.created_at desc limit 1) d on true
  cross join lateral (
    select coalesce(s.ordered_at, s.posting_date::timestamptz) as at) o
  where s.test_group = 'comments' and s.platform in ('instagram', 'facebook')
    and s.status in ('approved', 'ordered', 'delivered')
    and not (s.strategy_check_id is not null and s.order_status is null)
    and coalesce(s.post_url, d.post_url) ilike '%' || s.platform || '.com%'
    and (o.at >= now() - interval '3 days'
      or (o.at >= now() - interval '7 days' and coalesce(s.last_checked_at, '-infinity') < now() - interval '22 hours')
      or (s.order_status = 'placed' and s.last_checked_at is null and o.at >= now() - interval '30 days'));
$$;

-- Same as before, plus: replies are saved when the check knows them, and comments first looked for a day or more
-- after the order are missing at once when others of the set show (there is no second look at an old set).
create or replace function public.comment_set_record_check(p_set uuid, p_post_url text, p_seen jsonb, p_total int, p_real int)
returns void language plpgsql set search_path = public as $$
declare v_seen int := coalesce(jsonb_array_length(p_seen), 0);
begin
  update comment_set_items i set status = 'delivered', platform_comment_id = x.comment_id, likes = x.likes,
    replies = coalesce(x.replies, i.replies), seen_at = coalesce(i.seen_at, now())
  from jsonb_to_recordset(coalesce(p_seen, '[]'::jsonb)) as x(position int, comment_id text, likes int, replies int)
  where i.set_id = p_set and i.position = x.position;
  if v_seen > 0 then
    -- Once some of ours show, the ones that do not are missing (hidden by the platform or never delivered).
    update comment_set_items i set status = 'missing'
    where i.set_id = p_set and i.kind <> 'her_reply' and i.status = 'planned'
      and exists (select 1 from comment_sets s where s.id = p_set
        and (s.first_seen_at < now() - interval '3 hours' or s.ordered_at < now() - interval '1 day'));
  end if;
  update comment_sets s set post_url = coalesce(s.post_url, p_post_url), last_checked_at = now(),
    comments_total = p_total, comments_real = p_real,
    first_seen_at = case when v_seen > 0 then coalesce(s.first_seen_at, now()) else s.first_seen_at end,
    status = case when v_seen > 0 then 'delivered' else s.status end, updated_at = now()
  where s.id = p_set;
  perform comment_strategy_after_check(p_set);
end $$;

-- Instagram's replies, read apart from the comments. p_replies: [{comment_id, replies}]; p_gap: see replies_gap.
create function public.comment_set_record_replies(p_set uuid, p_replies jsonb, p_gap int)
returns void language plpgsql set search_path = public as $$
begin
  update comment_set_items i set replies = x.replies
  from jsonb_to_recordset(coalesce(p_replies, '[]'::jsonb)) as x(comment_id text, replies int)
  where i.set_id = p_set and i.platform_comment_id = x.comment_id;
  update comment_sets set replies_gap = p_gap, updated_at = now() where id = p_set;
end $$;

-- Every Instagram and Facebook post of the last p_days days with its content type, and how many comments of ours it
-- has (0 = none placed). real_comments and engagement leave ours out. Facebook gives no share count, so shares stay empty there.
create function public.comment_result_posts(p_days int)
returns table(platform text, content_type text, post_url text, account text, posted_at timestamptz, likes bigint, shares bigint,
  engagement bigint, placed int, real_comments bigint, set_ids uuid[])
language sql stable set search_path = public as $$
  with perf as (
    select 'instagram'::text as platform, p.post_id, p.post_url, p.account, p.posted_at, p.carousel_id, p.likes::bigint, p.comments::bigint, p.shares::bigint,
      substring(p.post_url from '/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)') as code
    from post_performance p where p.posted_at > now() - make_interval(days => p_days)
    union all
    select 'facebook', p.post_id, p.post_url, p.account, p.posted_at, p.carousel_id, p.likes::bigint, p.comments::bigint, p.shares::bigint, p.post_id
    from fb_post_performance p where p.posted_at > now() - make_interval(days => p_days)
  ),
  bought as (
    select s.id, s.platform,
      case s.platform when 'instagram' then substring(s.post_url from '/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)') else s.post_id end as code,
      s.platform || ':' || s.content_type || ':' || s.content_id as content_key,
      -- Facebook lists only some of a post's comments but counts them all, so there every bought one is taken off.
      case when s.last_checked_at is null or s.platform = 'facebook' then coalesce(s.order_quantity, 0)
           else (select count(*)::int from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply' and i.status = 'delivered') end as n
    from comment_sets s where s.order_status = 'placed'
  ),
  types as (select distinct on (source_id) source_id, content_type from post_deliveries order by source_id, id desc)
  select f.platform, t.content_type, f.post_url, f.account, f.posted_at, f.likes, f.shares,
    coalesce(f.likes, 0) + greatest(coalesce(f.comments, 0) - b.n, 0) + coalesce(f.shares, 0),
    b.n, greatest(f.comments - b.n, 0), b.ids
  from perf f
  left join types t on t.source_id = f.carousel_id
  cross join lateral (
    select coalesce(sum(x.n), 0)::int as n, coalesce(array_agg(x.id) filter (where x.id is not null), '{}') as ids
    from bought x where x.platform = f.platform
      and (x.code = f.code or x.content_key = f.platform || ':' || t.content_type || ':' || f.carousel_id)) b;
$$;

-- Posts with placed comments against the same content type, same platform, without: medians over the last p_days days.
-- Only posts a day old or more, and only content types that have a post with placed comments.
create function public.comment_results_by_type(p_days int default 30)
returns table(platform text, content_type text, posts_with int, posts_without int, likes_with numeric, likes_without numeric,
  comments_with numeric, comments_without numeric, shares_with numeric, shares_without numeric)
language sql stable set search_path = public as $$
  with p as (
    select *, cardinality(set_ids) > 0 as has from comment_result_posts(p_days)
    where content_type is not null and posted_at < now() - interval '1 day')
  select p.platform, p.content_type, (count(*) filter (where has))::int, (count(*) filter (where not has))::int,
    (percentile_cont(0.5) within group (order by likes) filter (where has))::numeric,
    (percentile_cont(0.5) within group (order by likes) filter (where not has))::numeric,
    (percentile_cont(0.5) within group (order by real_comments) filter (where has))::numeric,
    (percentile_cont(0.5) within group (order by real_comments) filter (where not has))::numeric,
    (percentile_cont(0.5) within group (order by shares) filter (where has))::numeric,
    (percentile_cont(0.5) within group (order by shares) filter (where not has))::numeric
  from p group by 1, 2 having bool_or(has) order by 3 desc, 1, 2;
$$;

-- The top 10 placed comments of each New York week (Monday to Sunday, by when they were bought), by likes, then
-- replies, then how engaged their post is. post_rank 1 = the week's most-engaged post with placed comments.
create function public.comment_top_weekly(p_weeks int default 5)
returns table(week_start date, place int, item_id uuid, comment text, kind text, likes int, replies int, platform text, content_type text,
  account text, post_url text, post_engagement bigint, post_rank int)
language sql stable set search_path = public as $$
  with posts as (select unnest(set_ids) as set_id, engagement from comment_result_posts(p_weeks * 7 + 14)),
  sets as (
    select s.*, date_trunc('week', s.ordered_at at time zone 'America/New_York')::date as wk, e.engagement
    from comment_sets s
    left join lateral (select max(p.engagement) as engagement from posts p where p.set_id = s.id) e on true
    where s.order_status = 'placed'
      and s.ordered_at at time zone 'America/New_York' >= date_trunc('week', now() at time zone 'America/New_York') - make_interval(weeks => p_weeks - 1)),
  ranked as (select sets.*, case when engagement is not null then (rank() over (partition by wk order by engagement desc nulls last))::int end as prank from sets),
  items as (
    select r.wk, i.id, i.text, i.kind, i.likes, i.replies, r.platform, r.content_type, r.account_handle, r.post_url, r.engagement, r.prank,
      (row_number() over (partition by r.wk order by i.likes desc nulls last, i.replies desc nulls last, r.engagement desc nulls last, i.set_id, i.position))::int as n
    from ranked r join comment_set_items i on i.set_id = r.id
    where i.kind <> 'her_reply' and i.status = 'delivered')
  select wk, n, id, text, kind, likes, replies, platform, content_type, account_handle, post_url, engagement, prank
  from items where n <= 10 order by wk desc, n;
$$;

revoke all on function public.comment_sets_to_read(), public.comment_set_record_replies(uuid, jsonb, int), public.comment_result_posts(int),
  public.comment_results_by_type(int), public.comment_top_weekly(int) from public, anon, authenticated;
grant execute on function public.comment_sets_to_read(), public.comment_set_record_replies(uuid, jsonb, int), public.comment_result_posts(int),
  public.comment_results_by_type(int), public.comment_top_weekly(int) to service_role;

-- One Facebook set (KQV-W-02, 2026-12-10) was given its Instagram twin's link and looked for there. Its own link, and
-- never checked, so the next run reads it.
update public.comment_sets s set post_url = d.post_url, last_checked_at = null, comments_total = null, comments_real = null
from public.post_deliveries d
where s.platform = 'facebook' and s.post_url ilike '%instagram.com%'
  and s.post_id = 'delivery-' || d.id and d.post_url ilike '%facebook.com%';

select mcp.sync_grants();
