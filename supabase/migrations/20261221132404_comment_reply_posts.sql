-- Comment Strategy CS-10, Comment reply posts (docs/COMMENT-STRATEGY-PLAN.md). Once a planted comment is live under a
-- picked post, the account answers it with a video, posted with Instagram's own "reply with video" so the comment
-- shows on screen. Decided by Garreth on 2026-12-21:
--   - the reply is made in the SAME lane as the post the comment is under (a Story Wall post gets a Story Wall reply);
--   - it is due within 4 days of the comment going live, the way creators answer comments; her text reply stays fast;
--   - it is posted from the same account, as a reply, and kept away from the Smart Scheduler.
-- How:
--   comment_reply_posts  one row per live planted comment: which lane, which account, the comment, the deadline.
--   next_story           a story-bank lane's writer gets its waiting reply first (the n8n writers), the soonest due.
--                        Lanes made by hand (Story Wall) read the list on the Comment Strategy page instead.
--   story_uses trigger   when a lane marks the reply's story used, the made post is linked to the reply and pinned to
--                        the account. The scheduler only takes rows with no account, so a pinned row stays out of it.
--   To-do                the made video is a "Reply with a video" task on that account; ticking it marks it posted.
-- Also fixed here: a story reserved for a planted comment could be let go after 12 hours, when next_story expires
-- reservations, so it could be marked used late or not at all. comment_reply holds are now never expired, and the
-- planted comment is no longer held through story_uses (Story Wall's batch maker skips any held story, so a hold
-- would have kept the reply out of the very lane it belongs to). Planted comments are never planted again.

create table public.comment_reply_posts (
  id           bigint generated always as identity primary key,
  set_id       uuid not null unique references public.comment_sets (id) on delete cascade,
  account_id   bigint not null,
  lane         text not null,
  story_id     bigint not null references public.story_bank (id) on delete cascade,
  post_url     text,
  comment_text text not null,
  comment_id   text,
  due_by       timestamptz not null,
  status       text not null default 'to_make' check (status in ('to_make', 'made', 'posted', 'skipped')),
  content_id   text,
  made_at      timestamptz,
  pinned_at    timestamptz,
  done_at      timestamptz,
  done_by      text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index comment_reply_posts_open on public.comment_reply_posts (lane, due_by) where status in ('to_make', 'made');
create index comment_reply_posts_story on public.comment_reply_posts (story_id);
comment on table public.comment_reply_posts is
  'Comment Strategy CS-10: a video answering a planted comment, made in the lane of the post the comment is under, due 4 days after the comment went live, posted by the same account with "reply with video".';
comment on column public.comment_reply_posts.lane is 'The content type the reply is made in: the lane of the post the comment is under.';
comment on column public.comment_reply_posts.story_id is 'The planted comment, saved to the story bank (CS-09). The lane makes the reply from it.';
comment on column public.comment_reply_posts.status is 'to_make: no post yet. made: the lane made it (content_id). posted: she posted it as a reply. skipped: not posted as a reply; the post goes back to the normal pool.';
comment on column public.comment_reply_posts.content_id is 'The made post, a row of the lane''s own table (content_type_registry.source_table).';
comment on column public.comment_reply_posts.pinned_at is 'When the made post was given the account, which keeps it out of the Smart Scheduler''s pool.';

-- The comment_reply lane stays switched off: it only holds the stories planted as comments. The reply videos are
-- made in their post's own lane.
update public.content_type_registry
   set lifecycle_note = 'Added 2026-12-21 for the Comment Strategy: holds the stories planted as comments, so they count as used. Not a posting lane: each reply video is made in the lane of the post the comment is under (CS-10, comment_reply_posts).'
 where content_type = 'comment_reply';
update public.story_lanes
   set brief = 'A story planted as a comment under a picked post (Comment Strategy). Listed so its stories count as used; nothing is written for this lane. The video answering the comment is made in the post''s own lane (comment_reply_posts).',
       updated_at = now()
 where lane = 'comment_reply';

alter table public.comment_reply_posts enable row level security;
revoke all on table public.comment_reply_posts from public, anon, authenticated;
grant all on table public.comment_reply_posts to service_role;

-- The planted story: never one that was itself a planted comment.
create or replace function public.comment_strategy_pick_story(p_content_type text, p_content_id text)
returns bigint language sql volatile set search_path = public as $$
  with post_story as (
    select coalesce(
      (select w.story_id from story_wall_posts w where p_content_type = 'story_wall_video' and w.content_id = p_content_id limit 1),
      (select u.story_id from story_uses u where u.lane = p_content_type and u.deck_ref = p_content_id and u.status = 'used'
        order by u.used_at desc nulls last limit 1)) as sid
  ),
  post_theme as (select b.theme from story_bank b join post_story p on b.id = p.sid)
  select b.id from story_bank b
  left join post_theme t on true
  where b.status in ('new', 'approved')
    and b.theme is not null and b.theme <> 'other'
    and length(b.text) between 150 and 1500
    and b.found_by is distinct from 'comment strategy'
    and b.id <> coalesce((select sid from post_story), -1)
    and not exists (select 1 from story_uses u where u.story_id = b.id and u.status in ('reserved', 'used'))
    and not exists (select 1 from comment_sets s where s.planted_story_id = b.id)
  order by (b.theme = t.theme) desc nulls last, (coalesce(b.judge_score, 0) >= 7) desc, b.judge_score desc nulls last, random()
  limit 1;
$$;

-- Gives a made reply post its account, so the Smart Scheduler (which only takes rows with no account) leaves it for
-- her. Only a row not yet given to anyone and not yet posted. True when the row now belongs to the account.
create function public.comment_reply_pin(p_reply bigint)
returns boolean language plpgsql set search_path = public as $$
declare
  r       comment_reply_posts%rowtype;
  g       content_type_registry%rowtype;
  v_prof  text;
  v_owner text;
begin
  select * into r from comment_reply_posts where id = p_reply;
  if not found or r.content_id is null or r.status <> 'made' then
    return false;
  end if;
  select * into g from content_type_registry where content_type = r.lane;
  select a.geelark_profile into v_prof from accounts a where a.id = r.account_id;
  if g.source_table is null or g.source_profile_column is null or v_prof is null then
    return false;
  end if;
  execute format('update %I set %I = $1 where %I::text = $2 and %I is null and posting_status is null',
                 g.source_table, g.source_profile_column, g.source_id_column, g.source_profile_column)
    using v_prof, r.content_id;
  execute format('select %I from %I where %I::text = $1', g.source_profile_column, g.source_table, g.source_id_column)
    into v_owner using r.content_id;
  if v_owner is distinct from v_prof then
    return false;
  end if;
  update comment_reply_posts set pinned_at = coalesce(pinned_at, now()), updated_at = now() where id = p_reply;
  return true;
exception when undefined_column or undefined_table then
  return false;
end $$;

-- Every made reply post not pinned yet. The lane may mark the story used before its own row exists, so the
-- dashboard's 10-minute tick sweeps until it can. Returns how many were pinned.
create function public.comment_reply_pin_due()
returns int language plpgsql set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in select id from comment_reply_posts where status = 'made' and pinned_at is null loop
    if comment_reply_pin(r.id) then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- A lane marked the reply's story used: that post is the reply. Linked, then pinned to the account. Runs as the
-- table's owner, so a writer that may add story uses but not touch the reply list is never refused because of it.
create function public.comment_reply_link()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if new.status = 'used' and new.deck_ref is not null then
    update comment_reply_posts
       set status = 'made', content_id = new.deck_ref, made_at = now(), updated_at = now()
     where id = (select id from comment_reply_posts
                  where story_id = new.story_id and lane = new.lane and status = 'to_make'
                  order by due_by limit 1)
    returning id into v_id;
    if v_id is not null then
      perform comment_reply_pin(v_id);
    end if;
  end if;
  return null;
end $$;

create trigger comment_reply_link
  after insert or update of status, deck_ref on public.story_uses
  for each row execute function public.comment_reply_link();

-- Once the delivery check sees the planted story under the post: her reply goes on the To-do (CS-08), the planted
-- comment goes back to the story bank (CS-09) and onto the list of reply posts to make, in the post's lane, due in
-- 4 days (CS-10). The story it came from is marked used. Runs at most once per set.
create or replace function public.comment_strategy_after_check(p_set uuid)
returns void language plpgsql set search_path = public as $$
declare
  s       comment_sets%rowtype;
  v_item  comment_set_items%rowtype;
  v_new   bigint;
  v_url   text;
  v_acct  bigint;
begin
  select * into s from comment_sets where id = p_set for update;
  if not found or s.strategy_check_id is null or s.comment_story_id is not null then
    return;
  end if;
  select * into v_item from comment_set_items i
  where i.set_id = p_set and i.kind = 'planted_story' and i.status = 'delivered'
  order by i.position limit 1;
  if not found then
    return;
  end if;

  v_url := coalesce(s.post_url, 'instagram') || '#planted-' || coalesce(v_item.platform_comment_id, v_item.id::text);
  insert into story_bank (source_url, platform, kind, parent_url, text, status, routed_to, found_by, theme)
  select v_url, 'instagram', 'comment', s.post_url, v_item.text, 'approved', array['comment_reply'], 'comment strategy', o.theme
  from (select 1) one
  left join story_bank o on o.id = s.planted_story_id
  on conflict (source_url) do nothing
  returning id into v_new;
  if v_new is null then
    select id into v_new from story_bank where source_url = v_url;
  end if;

  -- The story the comment retold: used, whatever became of its hold while the set waited.
  update story_uses set status = 'used', used_at = coalesce(used_at, now()), released_at = null
   where id = (select id from story_uses
                where story_id = s.planted_story_id and lane = 'comment_reply' and deck_ref = s.id::text
                order by id desc limit 1);
  if not found and s.planted_story_id is not null then
    insert into story_uses (story_id, lane, status, deck_ref, used_at, note)
    values (s.planted_story_id, 'comment_reply', 'used', s.id::text, now(), 'Planted as a comment under ' || coalesce(s.post_url, s.post_id));
  end if;

  select c.account_id into v_acct from comment_strategy_checks c where c.id = s.strategy_check_id;
  if v_new is not null and v_acct is not null then
    insert into comment_reply_posts (set_id, account_id, lane, story_id, post_url, comment_text, comment_id, due_by)
    values (s.id, v_acct, s.content_type, v_new, s.post_url, v_item.text, v_item.platform_comment_id, now() + interval '4 days')
    on conflict (set_id) do nothing;
  end if;

  update comment_sets set comment_story_id = v_new,
    reply_status = case when exists (select 1 from comment_set_items i where i.set_id = p_set and i.kind = 'her_reply') then 'todo' end,
    updated_at = now()
  where id = p_set;
end $$;

-- The reply video ticked on the To-do. posted: the made post is marked Posted today on the account; skipped: it was
-- not posted as a reply, so the post is handed back to the normal pool; made: back to waiting (undo). False when the
-- reply is not in a state for that.
create function public.comment_reply_mark(p_reply bigint, p_status text, p_by text)
returns boolean language plpgsql set search_path = public as $$
declare
  r      comment_reply_posts%rowtype;
  g      content_type_registry%rowtype;
  v_prof text;
  v_set  text;
begin
  if p_status not in ('made', 'posted', 'skipped') then
    return false;
  end if;
  select * into r from comment_reply_posts where id = p_reply for update;
  if not found or r.content_id is null or r.status = p_status or r.status = 'to_make'
     or (p_status <> 'made' and r.status <> 'made') then
    return false;
  end if;
  select * into g from content_type_registry where content_type = r.lane;
  select a.geelark_profile into v_prof from accounts a where a.id = r.account_id;

  if g.source_table is null or g.source_profile_column is null then
    null;
  elsif p_status = 'posted' then
    v_set := 'posting_status = ''Posted''';
    if g.source_date_column is not null then
      v_set := v_set || format(', %I = %L', g.source_date_column, (now() at time zone 'America/New_York')::date);
    end if;
    if g.source_time_column is not null then
      v_set := v_set || format(', %I = %L', g.source_time_column, to_char(now() at time zone 'America/New_York', 'HH24:MI:SS'));
    end if;
    execute format('update %I set %s where %I::text = $1 and %I = $2',
                   g.source_table, v_set, g.source_id_column, g.source_profile_column)
      using r.content_id, v_prof;
  elsif p_status = 'skipped' then
    execute format('update %I set %I = null where %I::text = $1 and %I = $2 and posting_status is null',
                   g.source_table, g.source_profile_column, g.source_id_column, g.source_profile_column)
      using r.content_id, v_prof;
  else
    -- Undo: a posted one loses its date and status, a skipped one gets its account back.
    v_set := 'posting_status = null';
    if g.source_date_column is not null then
      v_set := v_set || format(', %I = null', g.source_date_column);
    end if;
    if g.source_time_column is not null then
      v_set := v_set || format(', %I = null', g.source_time_column);
    end if;
    if r.status = 'posted' then
      execute format('update %I set %s where %I::text = $1 and %I = $2 and posting_status = ''Posted''',
                     g.source_table, v_set, g.source_id_column, g.source_profile_column)
        using r.content_id, v_prof;
    end if;
  end if;

  update comment_reply_posts
     set status = p_status,
         done_at = case when p_status = 'made' then null else now() end,
         done_by = case when p_status = 'made' then null else p_by end,
         pinned_at = case when p_status = 'skipped' then null else pinned_at end,
         updated_at = now()
   where id = p_reply;
  if p_status = 'made' then
    perform comment_reply_pin(p_reply);
  end if;
  return true;
end $$;

-- next_story, as before, with two changes for the Comment Strategy:
--   - a reply waiting for this lane goes first, the soonest due; it is given a lane fit so the writer's packet
--     reads as usual, and the packet says which comment it answers (comment_reply);
--   - holds on the comment_reply lane are never expired here: they belong to a comment set, not to a run.
create or replace function public.next_story(p_lane text, p_run_id text default null)
returns jsonb language plpgsql as $$
declare
  l        public.story_lanes;
  cfg      public.story_wiring_settings;
  v_floor  smallint;
  v_story  bigint;
  v_use    bigint;
  v_recent text[];
  v_want_tt boolean := false;
  v_reply  public.comment_reply_posts;
begin
  select * into l from public.story_lanes where lane = p_lane and active;
  if not found then raise exception 'next_story: no active lane %', p_lane; end if;
  select * into cfg from public.story_wiring_settings where id = 1;

  update public.story_uses
     set status = 'released', released_at = now(), note = 'reservation expired'
   where status = 'reserved' and lane <> 'comment_reply'
     and reserved_at < now() - make_interval(hours => cfg.reservation_hours);

  -- A comment reply waiting for this lane (Comment Strategy CS-10) comes before anything else.
  select r.* into v_reply
    from public.comment_reply_posts r
   where r.lane = p_lane and r.status = 'to_make'
     and not exists (select 1 from public.story_uses u
                      where u.story_id = r.story_id and u.lane = p_lane and u.status <> 'released')
   order by r.due_by
   limit 1
   for update of r skip locked;
  if v_reply.id is not null then
    v_story := v_reply.story_id;
    insert into public.story_lane_fit (story_id, lane, fit, reason, judged_by)
    values (v_story, p_lane, 10, 'Comment reply: answers a comment planted under one of our posts', 'comment strategy')
    on conflict (story_id, lane) do nothing;
  end if;

  if v_story is null then
    -- Kinds of the lane's last 2 picks that were not let go (a run's own holds count).
    select coalesce(array_agg(k), '{}') into v_recent
      from (select public.story_kind(u.story_id) as k
              from public.story_uses u
             where u.lane = p_lane and u.status <> 'released'
             order by u.id desc limit 2) r;

    -- TikTok comment turn (2026-11-28): with tiktok_comment_every = N, this pick takes a TikTok comment
    -- story first when none of the lane's last N-1 picks was one. A run's own holds count.
    if coalesce(cfg.tiktok_comment_every, 0) >= 1 then
      select count(*) filter (where b.platform = 'tiktok' and b.kind = 'comment') = 0 into v_want_tt
        from (select u.story_id from public.story_uses u
               where u.lane = p_lane and u.status <> 'released'
               order by u.id desc limit (cfg.tiktok_comment_every - 1)) r
        join public.story_bank b on b.id = r.story_id;
    end if;

    foreach v_floor in array array[l.min_score, l.fallback_score] loop
      select b.id into v_story
        from public.story_bank b
        join public.story_lane_fit f on f.story_id = b.id and f.lane = p_lane
       where b.status in ('new','approved')
         and b.judge_score >= v_floor
         and f.fit >= l.min_fit
         and not exists (select 1 from public.comment_reply_posts r where r.story_id = b.id)
         and not exists (select 1 from public.story_uses u
                          where u.story_id = b.id and u.lane = p_lane and u.status <> 'released')
         and (select count(*) from public.story_uses u
               where u.story_id = b.id and u.status <> 'released') < cfg.max_uses
       order by (v_want_tt and b.platform = 'tiktok' and b.kind = 'comment'
                 and coalesce(array_length(regexp_split_to_array(btrim(b.text), '\s+'), 1), 0) >= cfg.tiktok_comment_min_words) desc,
                (public.story_kind(b.id) = any (v_recent)) asc,
                b.judge_score desc, (b.kind = 'comment' or b.reactions_read_at is not null) desc, f.fit desc,
                b.talk_ratio desc nulls last, b.views desc nulls last, b.id
       limit 1
       for update of b skip locked;
      exit when v_story is not null;
    end loop;
  end if;

  if v_story is null then return null; end if;

  insert into public.story_uses (story_id, lane, run_id) values (v_story, p_lane, p_run_id)
  returning id into v_use;

  return (
    select jsonb_build_object(
             'use_id', v_use, 'lane', l.lane, 'lane_brief', l.brief, 'slide_count', l.slide_count,
             'fit', f.fit, 'fit_reason', f.reason, 'kind', public.story_kind(v_story),
             'story', to_jsonb(p),
             'proven_hooks', public.proven_hooks_for(p_lane, p.theme))
           || case when v_reply.id is not null then
                jsonb_build_object('comment_reply', jsonb_build_object(
                  'comment', v_reply.comment_text, 'post_url', v_reply.post_url, 'due_by', v_reply.due_by))
              else '{}'::jsonb end
      from public.v_story_packet p
      join public.story_lane_fit f on f.story_id = p.story_id and f.lane = p_lane
     where p.story_id = v_story);
end $$;

revoke all on function public.comment_reply_pin(bigint), public.comment_reply_pin_due(), public.comment_reply_link(),
  public.comment_reply_mark(bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.comment_reply_pin(bigint), public.comment_reply_pin_due(), public.comment_reply_link(),
  public.comment_reply_mark(bigint, text, text)
  to service_role;

select mcp.sync_grants();
