-- Comment Strategy: 20 to 30 posts a week get comments, the strongest first (asked for in a session on 2026-12-29;
-- the number is Garreth's). The limit was 2 posts a day, first come first served: of the 7 posts that passed 10,000
-- views in the first week, the first-hour rule flagged all 7 and picked 2.
--
--  1. The limit is the week's: 30 posts (Monday to Sunday, New York), at most 10 of them on one day. When it is
--     full, a stronger post takes the place of the weakest one nobody has approved yet. Weekly budget $120 (30 sets
--     of 10 premium comments cost $119.70).
--  2. A set the writer failed on is sent back to it, up to 3 times, instead of being dropped.
--  3. "Winning now": Instagram posts of the last 7 days far above the account's usual, picked or not, that a person
--     can add. Views are read again every 3 hours for a post's first 3 days.
--  4. A scorecard: posts that got comments against posts that passed the first hour and got none.
--
-- A post added by hand has 12 hours to get its set and 24 to be approved and bought, counted from when it was added.

alter table public.comment_strategy_settings
  add column max_picks_per_week int not null default 30 check (max_picks_per_week between 0 and 100);
comment on column public.comment_strategy_settings.max_picks_per_week is
  'Posts that get comments in a New York week (Monday to Sunday). max_picks_per_day only keeps one day from using it all.';
update public.comment_strategy_settings
   set max_picks_per_day = 10, weekly_budget_usd = 120, updated_at = now(), updated_by = '20 to 30 posts a week';

alter table public.comment_strategy_checks
  add column winner_added_at timestamptz,
  add column winner_added_by text,
  add column winner_views    int,
  add column latest_views    int,
  add column latest_at       timestamptz;
alter table public.comment_strategy_checks
  add column comments_from timestamptz generated always as
    (greatest(posted_at, case when override = 'added' then override_at end, winner_added_at)) stored;
comment on column public.comment_strategy_checks.winner_added_at is
  'Added from Winning now: already doing well, whatever its first hour said. Kept apart from picked, so the first-hour rule is still judged on its own picks.';
comment on column public.comment_strategy_checks.latest_views is 'Views at latest_at: read every 3 hours while the post is under 3 days old.';
comment on column public.comment_strategy_checks.comments_from is
  'Where the windows to write (12 hours) and to approve and buy (24 hours) its comments start: when it was posted, or added by hand.';

alter table public.comment_sets add column writer_retries int not null default 0;
comment on column public.comment_sets.writer_retries is 'Comment Strategy: times a set the writer gave up on was sent back to it (3 at most).';


-- Places used in the week p_at falls in: every post bought, and every post still able to be. One turned down, or not
-- bought within its day, gives its place back.
create function public.comment_strategy_week_used(p_at timestamptz default now(), p_except bigint default null)
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int
    from comment_strategy_checks c
    left join comment_sets s on s.id = c.comment_set_id
   where (c.picked or c.winner_added_at is not null)
     and c.id is distinct from p_except
     and date_trunc('week', c.comments_from at time zone 'America/New_York') = date_trunc('week', p_at at time zone 'America/New_York')
     and (s.order_status is not null
       or (coalesce(s.status, 'writing') <> 'skipped' and c.comments_from > now() - interval '24 hours'));
$$;

-- Takes a post's comments off the table, while nobody has approved them: the set leaves the To-do and its planted
-- story is free again. The post can be picked again later and gets a new set.
create function public.comment_strategy_retire_set(p_check bigint, p_note text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_set uuid;
begin
  update comment_sets s
     set status = 'skipped', strategy_note = p_note, planted_story_id = null, claimed_at = null, updated_at = now()
    from comment_strategy_checks c
   where c.id = p_check and s.id = c.comment_set_id and s.strategy_check_id = c.id
     and s.order_status is null and s.status in ('writing', 'drafted', 'failed')
  returning s.id into v_set;
  if v_set is null then
    return;
  end if;
  update story_uses set status = 'released', released_at = now()
   where lane = 'comment_reply' and deck_ref = v_set::text and status = 'reserved';
  update comment_strategy_checks set comment_set_id = null, updated_at = now() where id = p_check;
end $$;

-- True when a post that passed its first hour can have a place. When the day or the week is full, the weakest pick
-- with fewer first-hour views gives up its own, unless it was added by hand, approved or bought.
create function public.comment_strategy_make_room(p_id bigint, p_views int, p_posted timestamptz)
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
     and date_trunc('week', c.posted_at at time zone 'America/New_York') = date_trunc('week', p_posted at time zone 'America/New_York')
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

-- As before, but the pick goes through comment_strategy_make_room, one post at a time.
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
  v_pick  boolean;
  v_why   text;
begin
  -- Posts are read a few at a time; the limits only hold when they are judged one by one.
  perform pg_advisory_xact_lock(hashtext('comment_strategy_pick'));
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

  v_times := case when u.usual_views is null then null else round(v_views::numeric / greatest(u.usual_views, 1), 2) end;
  v_pick := false;
  if u.basis = 'none' then
    v_why := 'Not enough first-hour history yet to know the usual';
  elsif v_views < s.pick_min_views then
    v_why := format('%s views, under the %s-view floor', v_views, s.pick_min_views);
  else
    v_why := format('%sx %s usual first hour (%s vs %s views)', v_times,
                    case u.basis when 'account' then 'its' else 'the fleet''s' end, v_views, u.usual_views);
    if v_times >= s.pick_multiple then
      v_pick := comment_strategy_make_room(p_id, v_views, c.posted_at);
      if not v_pick then
        v_why := v_why || ', but stronger posts have the places';
      end if;
    end if;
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

-- Yurie adds or removes a pick. Adding is refused only when the week is full ('week_full'). Removing one takes its
-- comments off the To-do too, unless they are already approved.
create or replace function public.comment_strategy_set_pick(p_id bigint, p_pick boolean, p_by text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c     comment_strategy_checks%rowtype;
  v_max int;
begin
  perform pg_advisory_xact_lock(hashtext('comment_strategy_pick'));
  select * into c from comment_strategy_checks where id = p_id for update;
  if not found or c.status <> 'checked' then
    return 'not_checked';
  end if;
  if p_pick and not c.picked then
    select max_picks_per_week into v_max from comment_strategy_settings;
    if comment_strategy_week_used(now(), p_id) >= v_max then
      return 'week_full';
    end if;
  end if;
  update comment_strategy_checks
     set override    = case when p_pick = coalesce(auto_pick, false) then null when p_pick then 'added' else 'removed' end,
         override_by = case when p_pick = coalesce(auto_pick, false) then null else p_by end,
         override_at = case when p_pick = coalesce(auto_pick, false) then null else now() end,
         updated_at  = now()
   where id = p_id;
  if not p_pick and c.winner_added_at is null then
    perform comment_strategy_retire_set(p_id, 'Taken off the picks.');
  end if;
  return 'ok';
end;
$$;


-- One fresh reading of a post's views. Null views (Instagram did not answer) only move the time on, so a post that
-- is gone does not hold up the others.
create function public.comment_strategy_latest(p_id bigint, p_views int)
returns void language sql security definer set search_path = public, pg_temp as $$
  update comment_strategy_checks set latest_views = coalesce(p_views, latest_views), latest_at = now(), updated_at = now() where id = p_id;
$$;

-- Winning now: posts of the last 7 days with at least 1,000 views and 5 times the account's usual (the median of its
-- posts of the last 30 days, a day old or more; the fleet's when it has under 5), that have no comments coming.
create function public.comment_strategy_winners()
returns table(id bigint, account text, permalink text, content_type text, posted_at timestamptz, views_now int, usual_views int, times_usual numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with recent as (
    select p.account, p.post_id, max(p.views)::numeric as views from post_performance p
     where p.posted_at between now() - interval '30 days' and now() - interval '1 day' and p.views is not null
     group by 1, 2
  ),
  usual as (select r.account, percentile_cont(0.5) within group (order by r.views) as v from recent r group by 1 having count(*) >= 5),
  fleet as (select percentile_cont(0.5) within group (order by r.views) as v from recent r),
  daily as (
    select p.post_id, max(p.views)::int as views from post_performance p where p.posted_at > now() - interval '8 days' group by 1
  ),
  posts as (
    select c.*, greatest(c.views, c.day1_views, c.week1_views, c.latest_views, d.views) as v_now,
      greatest(coalesce(u.v, f.v, 1), 1) as v_usual
    from comment_strategy_checks c
    cross join fleet f
    left join usual u on u.account = c.account_handle
    left join daily d on d.post_id = c.media_id
    where c.posted_at > now() - interval '7 days' and c.status in ('checked', 'missed')
      and c.comment_set_id is null and c.winner_added_at is null
      and not (c.picked and c.phase = 'buying' and c.comments_from > now() - interval '12 hours')
      and not exists (select 1 from comment_sets s where s.platform = 'instagram' and s.order_status is not null
        and (s.post_id = c.media_id or s.post_url = c.permalink))
  )
  select p.id, p.account_handle, p.permalink, p.content_type, p.posted_at, p.v_now, round(p.v_usual)::int, round((p.v_now / p.v_usual)::numeric, 1)
    from posts p
   where p.v_now >= 1000 and p.v_now >= 5 * p.v_usual
   order by p.v_now desc
   limit 15;
$$;

-- A person adds one of them. 'ok', 'already' (it has comments or is no longer listed), 'buying_off' or 'week_full'.
create function public.comment_strategy_add_winner(p_id bigint, p_by text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s       comment_strategy_settings%rowtype;
  v_views int;
begin
  perform pg_advisory_xact_lock(hashtext('comment_strategy_pick'));
  select * into s from comment_strategy_settings;
  if not s.buying_on then
    return 'buying_off';
  end if;
  select w.views_now into v_views from comment_strategy_winners() w where w.id = p_id;
  if v_views is null then
    return 'already';
  end if;
  if comment_strategy_week_used(now(), p_id) >= s.max_picks_per_week then
    return 'week_full';
  end if;
  update comment_strategy_checks
     set winner_added_at = now(), winner_added_by = p_by, winner_views = v_views, updated_at = now()
   where id = p_id;
  return 'ok';
end $$;


-- As before, but also for a post added from Winning now.
create or replace function public.comment_strategy_seed(p_check bigint)
returns uuid language plpgsql set search_path = public as $$
declare
  c         comment_strategy_checks%rowtype;
  v_ct      text;
  v_cid     text;
  v_profile text;
  v_story   bigint;
  v_set     uuid;
  v_target  int;
  v_why     text;
begin
  select * into c from comment_strategy_checks where id = p_check for update;
  if not found or c.comment_set_id is not null or not ((c.picked and c.phase = 'buying') or c.winner_added_at is not null) then
    return null;
  end if;
  v_why := case when c.winner_added_at is not null then format('Already winning: %s views', c.winner_views) else c.pick_reason end;
  select pd.content_type, pd.source_id into v_ct, v_cid from post_deliveries pd where pd.id = c.delivery_id;
  v_ct  := coalesce(v_ct, 'instagram_post');
  v_cid := coalesce(v_cid, c.media_id);
  select a.geelark_profile into v_profile from accounts a where a.id = c.account_id;
  v_story := comment_strategy_pick_story(v_ct, v_cid);
  -- The writer writes comment_target comments, and the planted story on top when there is one.
  select st.comments_per_post - case when v_story is not null then 1 else 0 end into v_target from comment_strategy_settings st;
  v_target := coalesce(v_target, 9);

  insert into comment_sets as s (content_type, content_id, platform, geelark_profile, username, account_handle, post_id,
      post_url, posting_date, pick_reason, test_group, status, requested_by, attempts, comment_target,
      strategy_check_id, planted_story_id)
  values (v_ct, v_cid, 'instagram', v_profile, c.account_handle, c.account_handle, c.media_id,
      c.permalink, (c.posted_at at time zone 'America/New_York')::date, v_why, 'comments', 'writing',
      'comment strategy', 0, v_target, c.id, v_story)
  on conflict (content_type, content_id, platform) do update set
    status = 'writing', test_group = 'comments', batch_id = null, requested_by = 'comment strategy',
    regenerate_positions = null, claimed_at = null, attempts = 0, writer_error = null, writer_retries = 0,
    strategy_note = null, post_id = excluded.post_id,
    post_url = coalesce(s.post_url, excluded.post_url), comment_target = excluded.comment_target,
    pick_reason = excluded.pick_reason, strategy_check_id = excluded.strategy_check_id, planted_story_id = excluded.planted_story_id,
    approved_at = null, approved_by = null, decided_at = null, decided_by = null, updated_at = now()
  where s.order_status is null and s.status not in ('ordered', 'delivered')
  returning id into v_set;

  if v_set is null then
    select id into v_set from comment_sets where content_type = v_ct and content_id = v_cid and platform = 'instagram';
    update comment_strategy_checks set comment_set_id = v_set, updated_at = now() where id = c.id;
    return null;
  end if;
  if v_story is not null then
    insert into story_uses (story_id, lane, status, deck_ref, note)
    values (v_story, 'comment_reply', 'reserved', v_set::text, 'Planted as a comment under ' || coalesce(c.permalink, c.media_id));
  end if;
  update comment_strategy_checks set comment_set_id = v_set, updated_at = now() where id = c.id;
  return v_set;
end $$;

-- Every post with a place still waiting for its set, the strongest first. Within 12 hours of being posted or added.
create or replace function public.comment_strategy_seed_due()
returns int language plpgsql set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if not exists (select 1 from comment_strategy_settings where buying_on) then
    return 0;
  end if;
  for r in
    select c.id from comment_strategy_checks c
    where ((c.picked and c.phase = 'buying' and c.status = 'checked') or c.winner_added_at is not null)
      and c.comment_set_id is null and c.comments_from > now() - interval '12 hours'
    order by coalesce(c.winner_views, c.views) desc
  loop
    if comment_strategy_seed(r.id) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Sends sets the writer gave up on back to it, 3 times at most and only while they can still be bought. Returns how
-- many Comment Strategy sets are waiting for the writer, so the tick knows whether to wake it.
create function public.comment_strategy_writer_due()
returns int language plpgsql set search_path = public as $$
declare
  n int;
begin
  if not exists (select 1 from comment_strategy_settings where buying_on) then
    return 0;
  end if;
  update comment_sets s
     set status = 'writing', attempts = 0, claimed_at = null, writer_error = null, writer_retries = s.writer_retries + 1, updated_at = now()
    from comment_strategy_checks c
   where c.id = s.strategy_check_id and c.comment_set_id = s.id
     and (c.picked or c.winner_added_at is not null)
     and s.status = 'failed' and s.order_status is null and s.writer_retries < 3
     and c.comments_from > now() - interval '24 hours';
  select count(*) into n from comment_sets s
   where s.strategy_check_id is not null and s.status = 'writing'
     and (s.claimed_at is null or s.claimed_at < now() - interval '15 minutes');
  return n;
end $$;

-- As before, but the day to buy in counts from when a post was added by hand, and the strongest is bought first.
create or replace function public.comment_strategy_orders_due()
returns table(set_id uuid, check_id bigint, post_url text, comments text[], week_spent numeric, weekly_budget numeric)
language sql stable set search_path = public as $$
  select s.id, c.id, coalesce(s.post_url, c.permalink),
    (select array_agg(i.text order by i.position) from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply'),
    (select coalesce(sum(s2.order_cost), 0) from comment_sets s2
      where s2.strategy_check_id is not null and s2.order_status = 'placed'
        and (s2.ordered_at at time zone 'America/New_York')::date >= date_trunc('week', now() at time zone 'America/New_York')::date),
    st.weekly_budget_usd
  from comment_sets s
  join comment_strategy_checks c on c.id = s.strategy_check_id
  cross join comment_strategy_settings st
  where st.buying_on and (c.picked or c.winner_added_at is not null) and s.status = 'approved' and s.order_status is null
    and c.comments_from > now() - interval '24 hours'
  order by coalesce(c.winner_views, c.views) desc;
$$;


-- Did it work: Instagram posts a day old or more, from the last p_days days, in three groups. got = comments bought on
-- a first-hour pick; passed = passed the first hour, no comments; rest = did not pass. Posts added from Winning now are
-- left out: they were winners before their comments. Medians; real comments leave out the bought ones.
create function public.comment_strategy_scorecard(p_days int default 30)
returns table(grp text, posts int, first_hour numeric, day_later numeric, growth numeric, week_later numeric, reached_10k int, real_comments numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with p as (
    select c.views, c.day1_views, c.week1_views, greatest(c.day1_views, c.week1_views, c.latest_views) as best,
      case when s.order_status = 'placed' then s.comments_real else coalesce(c.week1_comments, c.day1_comments) end as real_c,
      case when s.order_status = 'placed' then 'got'
           when c.times_usual >= st.pick_multiple and c.views >= st.pick_min_views then 'passed'
           else 'rest' end as grp
    from comment_strategy_checks c
    cross join comment_strategy_settings st
    left join comment_sets s on s.id = c.comment_set_id
    where c.status = 'checked' and c.day1_views is not null and c.winner_added_at is null
      and c.posted_at > now() - make_interval(days => p_days)
  )
  select p.grp, count(*)::int,
    (percentile_cont(0.5) within group (order by p.views))::numeric,
    (percentile_cont(0.5) within group (order by p.day1_views))::numeric,
    round((percentile_cont(0.5) within group (order by p.day1_views::numeric / nullif(p.views, 0)))::numeric, 1),
    (percentile_cont(0.5) within group (order by p.week1_views))::numeric,
    (count(*) filter (where p.best >= 10000))::int,
    round(avg(p.real_c), 1)
  from p group by 1;
$$;


-- A set approved but not bought has nothing under its post to look for, whichever page it came from: the Comment
-- Generator's sets are approved before they are bought too, from today.
create or replace function public.comment_sets_to_read()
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
    and s.status in ('ordered', 'delivered')
    and coalesce(s.post_url, d.post_url) ilike '%' || s.platform || '.com%'
    and (o.at >= now() - interval '3 days'
      or (o.at >= now() - interval '7 days' and coalesce(s.last_checked_at, '-infinity') < now() - interval '22 hours')
      or (s.order_status = 'placed' and s.last_checked_at is null and o.at >= now() - interval '30 days'));
$$;


revoke all on function public.comment_strategy_week_used(timestamptz, bigint), public.comment_strategy_retire_set(bigint, text),
  public.comment_strategy_make_room(bigint, int, timestamptz), public.comment_strategy_latest(bigint, int),
  public.comment_strategy_winners(), public.comment_strategy_add_winner(bigint, text),
  public.comment_strategy_writer_due(), public.comment_strategy_scorecard(int),
  public.comment_strategy_record(bigint, jsonb, text), public.comment_strategy_set_pick(bigint, boolean, text)
  from public, anon, authenticated;
grant execute on function public.comment_strategy_week_used(timestamptz, bigint), public.comment_strategy_retire_set(bigint, text),
  public.comment_strategy_make_room(bigint, int, timestamptz), public.comment_strategy_latest(bigint, int),
  public.comment_strategy_winners(), public.comment_strategy_add_winner(bigint, text),
  public.comment_strategy_writer_due(), public.comment_strategy_scorecard(int),
  public.comment_strategy_record(bigint, jsonb, text), public.comment_strategy_set_pick(bigint, boolean, text)
  to service_role;

select mcp.sync_grants();
