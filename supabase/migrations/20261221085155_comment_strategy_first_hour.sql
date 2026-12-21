-- Comment Strategy, group 1 "First-hour check" (CS-02, CS-03, CS-04; plan in
-- docs/COMMENT-STRATEGY-PLAN.md, decided by Czedrick 2026-12-18, tables agreed
-- by Garreth 2026-12-21).
--
-- Every Instagram post on a connected phone-farm account is read through the
-- Meta connection about 60 minutes after it went up. Posts well above that
-- account's usual first hour are picked (at most 2 a day); Yurie can add or
-- remove a pick. A day and a week later the same post is read again, picked or
-- not, so the pick bar can be judged against what actually took off.
--
-- The dashboard route /api/comment-strategy/tick does the reading (every 10
-- minutes, started by pg_cron in a later migration at go-live). Everything it
-- decides is decided here, in one place.


-- ─────────────────────────────────────────────────────────────────────────────
-- One row of settings.
create table public.comment_strategy_settings (
  id                 boolean     primary key default true check (id),
  started_at         timestamptz,
  buying_on          boolean     not null default false,
  max_picks_per_day  int         not null default 2 check (max_picks_per_day between 0 and 10),
  pick_multiple      numeric(4,2) not null default 2.0 check (pick_multiple >= 1),
  pick_min_views     int         not null default 100 check (pick_min_views >= 0),
  weekly_budget_usd  numeric(8,2) not null default 56 check (weekly_budget_usd >= 0),
  test_weeks_end     date,
  updated_at         timestamptz not null default now(),
  updated_by         text
);

comment on table public.comment_strategy_settings is
  'Comment Strategy settings, one row. started_at = go-live (posts before it are never checked, NULL = off). '
  'buying_on false during the 1-2 test weeks (Czedrick, 2026-12-18). A post is picked when its first-hour views are '
  'at least pick_multiple x the account''s usual and at least pick_min_views, at most max_picks_per_day a New York day.';

insert into public.comment_strategy_settings (id) values (true);


-- ─────────────────────────────────────────────────────────────────────────────
-- One row per Instagram post.
create table public.comment_strategy_checks (
  id                  bigint      generated always as identity primary key,
  account_id          bigint      not null references public.accounts (id),
  account_handle      text        not null,
  media_id            text        not null unique,
  permalink           text,
  media_type          text,
  caption             text,
  posted_at           timestamptz not null,
  due_at              timestamptz not null,
  delivery_id         bigint      references public.post_deliveries (id) on delete set null,
  content_type        text,
  status              text        not null default 'waiting'
    check (status in ('waiting', 'checked', 'missed')),
  attempts            int         not null default 0,
  last_error          text,
  checked_at          timestamptz,
  minutes_after_post  int,
  views               int,
  reach               int,
  likes               int,
  comments            int,
  shares              int,
  saves               int,
  usual_views         int,
  usual_basis         text        check (usual_basis in ('account', 'fleet', 'none')),
  usual_sample        int,
  times_usual         numeric(6,2),
  auto_pick           boolean,
  pick_reason         text,
  override            text        check (override in ('added', 'removed')),
  override_by         text,
  override_at         timestamptz,
  picked              boolean     generated always as (
    case override when 'added' then true when 'removed' then false else coalesce(auto_pick, false) end
  ) stored,
  phase               text        check (phase in ('test', 'buying')),
  comment_set_id      uuid        references public.comment_sets (id) on delete set null,
  day1_views          int,
  day1_comments       int,
  day1_at             timestamptz,
  week1_views         int,
  week1_comments      int,
  week1_at            timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.comment_strategy_checks is
  'Comment Strategy first-hour check, one row per Instagram post (CS-02/03/04). posted_at is Instagram''s own time; '
  'due_at = posted_at + 60 min. waiting -> checked, or missed after 30 minutes of failed reads. auto_pick/pick_reason = '
  'the rule''s decision; override = Yurie''s add or remove; picked = the result. phase test = buying was off. '
  'day1_/week1_ = the same post read again 24 h and 7 days after posting, picked or not.';

create index comment_strategy_checks_waiting on public.comment_strategy_checks (due_at) where status = 'waiting';
create index comment_strategy_checks_account on public.comment_strategy_checks (account_id, posted_at desc);
create index comment_strategy_checks_posted on public.comment_strategy_checks (posted_at desc);

alter table public.comment_strategy_settings enable row level security;
alter table public.comment_strategy_checks   enable row level security;
revoke all on table public.comment_strategy_settings from anon, authenticated;
revoke all on table public.comment_strategy_checks   from anon, authenticated;
grant select, update on table public.comment_strategy_settings to service_role;
grant select, insert, update on table public.comment_strategy_checks to service_role;


-- ─────────────────────────────────────────────────────────────────────────────
-- CS-04: which To-do hand-out a post came from. The link Yurie pasted first
-- (it holds the post's shortcode), else the caption, by the same rule as the
-- autolink (caption_match_key, 12+ characters, hand-outs from 3 days before
-- the post to 1 day after). Facebook copies (mirror_of) are skipped. Only a
-- single match counts.
create or replace function public.comment_strategy_link_delivery(p_id bigint)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c          comment_strategy_checks%rowtype;
  v_code     text;
  v_key      text;
  v_delivery bigint;
  v_type     text;
begin
  select * into c from comment_strategy_checks where id = p_id;
  if not found or c.delivery_id is not null then
    return c.delivery_id;
  end if;

  v_code := substring(c.permalink from '/(?:p|reel|reels|tv)/([A-Za-z0-9_-]+)');
  if v_code is not null then
    select min(d.id), min(d.content_type) into v_delivery, v_type
      from post_deliveries d
     where d.account_id = c.account_id and d.mirror_of is null
       and d.post_url like '%/' || v_code || '%'
    having count(*) = 1;
  end if;

  if v_delivery is null then
    v_key := caption_match_key(c.caption);
    if length(coalesce(v_key, '')) >= 12 then
      select min(d.id), min(d.content_type) into v_delivery, v_type
        from post_deliveries d
       where d.account_id = c.account_id and d.mirror_of is null
         and d.status in ('queued', 'scheduled', 'posted')
         and d.created_at between c.posted_at - interval '3 days' and c.posted_at + interval '1 day'
         and caption_match_key(hand_post_caption(d.content_type, d.source_table, d.source_id)) = v_key
      having count(*) = 1;
    end if;
  end if;

  if v_delivery is not null then
    update comment_strategy_checks
       set delivery_id = v_delivery, content_type = v_type, updated_at = now()
     where id = p_id;
  end if;
  return v_delivery;
end;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- New posts the tick found on Instagram: [{account_id, account_handle,
-- media_id, permalink, media_type, caption, posted_at}]. Only posts from
-- go-live on; a post seen again is left alone. One seen too late to read near
-- its 60-minute mark (over 90 minutes old) goes in as missed. Returns how many
-- were new.
create or replace function public.comment_strategy_add_posts(p_posts jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz;
  v_new   int := 0;
  r       record;
begin
  select started_at into v_start from comment_strategy_settings;
  if v_start is null then
    return 0;
  end if;

  for r in
    insert into comment_strategy_checks
      (account_id, account_handle, media_id, permalink, media_type, caption, posted_at, due_at, status, last_error)
    select (p ->> 'account_id')::bigint, p ->> 'account_handle', p ->> 'media_id', p ->> 'permalink',
           p ->> 'media_type', p ->> 'caption', (p ->> 'posted_at')::timestamptz,
           (p ->> 'posted_at')::timestamptz + interval '60 minutes',
           case when (p ->> 'posted_at')::timestamptz < now() - interval '90 minutes' then 'missed' else 'waiting' end,
           case when (p ->> 'posted_at')::timestamptz < now() - interval '90 minutes' then 'Found after its first hour had passed' end
      from jsonb_array_elements(p_posts) p
     where (p ->> 'posted_at')::timestamptz >= v_start
    on conflict (media_id) do nothing
    returning id
  loop
    v_new := v_new + 1;
    perform comment_strategy_link_delivery(r.id);
  end loop;
  return v_new;
end;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- The account's usual first hour when a post is judged: the median views of
-- its last 10 checked posts (3 needed), else the median of the last 30 checked
-- posts across all accounts (5 needed), else nothing to compare with.
create or replace function public.comment_strategy_usual(p_account_id bigint, p_before timestamptz)
returns table (usual_views int, basis text, sample int)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with mine as (
    select views from comment_strategy_checks
     where account_id = p_account_id and status = 'checked' and views is not null and posted_at < p_before
     order by posted_at desc limit 10
  ), fleet as (
    select views from comment_strategy_checks
     where status = 'checked' and views is not null and posted_at < p_before
     order by posted_at desc limit 30
  )
  select round(percentile_cont(0.5) within group (order by views))::int, 'account', count(*)::int
    from mine having count(*) >= 3
  union all
  select round(percentile_cont(0.5) within group (order by views))::int, 'fleet', count(*)::int
    from fleet having count(*) >= 5 and (select count(*) from mine) < 3
  union all
  select null, 'none', 0
   where (select count(*) from mine) < 3 and (select count(*) from fleet) < 5;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- CS-02 + CS-03: save one first-hour reading and decide the pick. p_reading =
-- {views, reach, likes, comments, shares, saves}; or p_error when Instagram
-- did not answer, which is retried on the next tick until 30 minutes past the
-- due time, then the post shows as missed. Returns the row's status.
create or replace function public.comment_strategy_record(p_id bigint, p_reading jsonb, p_error text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c       comment_strategy_checks%rowtype;
  s       comment_strategy_settings%rowtype;
  u       record;
  v_views int;
  v_times numeric;
  v_today int;
  v_pick  boolean;
  v_why   text;
begin
  select * into c from comment_strategy_checks where id = p_id for update;
  if not found or c.status <> 'waiting' then
    return coalesce(c.status, 'gone');
  end if;

  if p_error is not null then
    update comment_strategy_checks
       set attempts = attempts + 1, last_error = left(p_error, 300),
           status = case when now() > due_at + interval '30 minutes' then 'missed' else 'waiting' end,
           updated_at = now()
     where id = p_id;
    return case when now() > c.due_at + interval '30 minutes' then 'missed' else 'waiting' end;
  end if;

  select * into s from comment_strategy_settings;
  v_views := (p_reading ->> 'views')::int;
  select * into u from comment_strategy_usual(c.account_id, c.posted_at);

  select count(*) into v_today
    from comment_strategy_checks
   where picked and id <> p_id
     and (posted_at at time zone 'America/New_York')::date = (c.posted_at at time zone 'America/New_York')::date;

  v_times := case when u.usual_views is null then null else round(v_views::numeric / greatest(u.usual_views, 1), 2) end;
  v_pick := false;
  if u.basis = 'none' then
    v_why := 'Not enough first-hour history yet to know the usual';
  elsif v_views < s.pick_min_views then
    v_why := format('%s views, under the %s-view floor', v_views, s.pick_min_views);
  elsif v_times < s.pick_multiple then
    v_why := format('%sx %s usual first hour (%s vs %s views)', v_times,
                    case u.basis when 'account' then 'its' else 'the fleet''s' end, v_views, u.usual_views);
  elsif v_today >= s.max_picks_per_day then
    v_why := format('%sx %s usual, but %s picks already that day', v_times,
                    case u.basis when 'account' then 'its' else 'the fleet''s' end, v_today);
  else
    v_pick := true;
    v_why := format('%sx %s usual first hour (%s vs %s views)', v_times,
                    case u.basis when 'account' then 'its' else 'the fleet''s' end, v_views, u.usual_views);
  end if;

  update comment_strategy_checks
     set status = 'checked', checked_at = now(),
         minutes_after_post = round(extract(epoch from now() - posted_at) / 60)::int,
         views = v_views, reach = (p_reading ->> 'reach')::int, likes = (p_reading ->> 'likes')::int,
         comments = (p_reading ->> 'comments')::int, shares = (p_reading ->> 'shares')::int,
         saves = (p_reading ->> 'saves')::int,
         usual_views = u.usual_views, usual_basis = u.basis, usual_sample = u.sample, times_usual = v_times,
         auto_pick = v_pick, pick_reason = v_why,
         phase = case when s.buying_on then 'buying' else 'test' end,
         attempts = attempts + 1, last_error = null, updated_at = now()
   where id = p_id;
  perform comment_strategy_link_delivery(p_id);
  return 'checked';
end;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- The day-later and week-later readings ('day1' / 'week1').
create or replace function public.comment_strategy_followup(p_id bigint, p_kind text, p_views int, p_comments int)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_kind = 'day1' then
    update comment_strategy_checks
       set day1_views = p_views, day1_comments = p_comments, day1_at = now(), updated_at = now()
     where id = p_id and day1_at is null;
  elsif p_kind = 'week1' then
    update comment_strategy_checks
       set week1_views = p_views, week1_comments = p_comments, week1_at = now(), updated_at = now()
     where id = p_id and week1_at is null;
  else
    raise exception 'Unknown reading %', p_kind;
  end if;
end;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- Yurie adds or removes a pick. Adding is refused when the day already has its
-- picks. Choosing what the rule chose clears the override. Returns 'ok',
-- 'not_checked' or 'day_full'.
create or replace function public.comment_strategy_set_pick(p_id bigint, p_pick boolean, p_by text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c       comment_strategy_checks%rowtype;
  v_max   int;
  v_today int;
begin
  select * into c from comment_strategy_checks where id = p_id for update;
  if not found or c.status <> 'checked' then
    return 'not_checked';
  end if;
  if p_pick and not c.picked then
    select max_picks_per_day into v_max from comment_strategy_settings;
    select count(*) into v_today
      from comment_strategy_checks
     where picked and id <> p_id
       and (posted_at at time zone 'America/New_York')::date = (c.posted_at at time zone 'America/New_York')::date;
    if v_today >= v_max then
      return 'day_full';
    end if;
  end if;
  update comment_strategy_checks
     set override    = case when p_pick = coalesce(auto_pick, false) then null when p_pick then 'added' else 'removed' end,
         override_by = case when p_pick = coalesce(auto_pick, false) then null else p_by end,
         override_at = case when p_pick = coalesce(auto_pick, false) then null else now() end,
         updated_at  = now()
   where id = p_id;
  return 'ok';
end;
$$;


-- ─────────────────────────────────────────────────────────────────────────────
-- What the weekly Account Experiments check-in reads: per New York week (from
-- Monday) and phase, picked posts against the posts not picked. Bought vs real
-- comments join in with the "Seed the picks" group; until then comments are
-- all real (nothing is bought in the test weeks).
create or replace view public.v_comment_strategy_weekly
with (security_invoker = true)
as
select date_trunc('week', posted_at at time zone 'America/New_York')::date as week_start,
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

comment on view public.v_comment_strategy_weekly is
  'Comment Strategy weekly summary for the Account Experiments check-in: test weeks (buying off) vs buying weeks.';

revoke all on table public.v_comment_strategy_weekly from anon, authenticated;
grant select on table public.v_comment_strategy_weekly to service_role;


-- ─────────────────────────────────────────────────────────────────────────────
revoke all on function public.comment_strategy_link_delivery(bigint), public.comment_strategy_add_posts(jsonb),
  public.comment_strategy_usual(bigint, timestamptz), public.comment_strategy_record(bigint, jsonb, text),
  public.comment_strategy_followup(bigint, text, int, int), public.comment_strategy_set_pick(bigint, boolean, text)
  from public, anon, authenticated;
grant execute on function public.comment_strategy_link_delivery(bigint), public.comment_strategy_add_posts(jsonb),
  public.comment_strategy_usual(bigint, timestamptz), public.comment_strategy_record(bigint, jsonb, text),
  public.comment_strategy_followup(bigint, text, int, int), public.comment_strategy_set_pick(bigint, boolean, text)
  to service_role;

-- Claude's read-only connection sees the new tables too.
select mcp.sync_grants();
