-- Comment Strategy part 2, "Seed the picks" (CS-05, CS-06, CS-07 in docs/COMMENT-STRATEGY-PLAN.md; groups agreed
-- with Garreth on 2026-12-21). Once buying is on, a post the first-hour check picks gets a comment set of its own:
-- comments, one of them a planted story (a related, unused story from the story bank, retold as a viewer's
-- comment), and her reply to it. How many is a setting (comments_per_post, 10 by default, planted story included).
-- The dashboard's 10-minute tick asks for the set and wakes the n8n writer. Nothing is bought until Yurie approves
-- the set on her To-do (Garreth, 2026-12-21); then the tick buys it (premium, within the weekly budget). The n8n
-- delivery check then reads it like any bought set.
-- The first steps of part 3 are here too, because they happen when the delivery check sees the planted story:
-- her reply goes on the To-do (CS-08) and the planted story goes back to the story bank (CS-09).

-- Buying turns on by itself once, when the test week ends; after that only a person switches it.
alter table public.comment_strategy_settings add column buying_started_at timestamptz;
comment on column public.comment_strategy_settings.buying_started_at is
  'When buying first went on. The tick turns buying on once, the day the test week ends; after that only a person turns it off or on.';
alter table public.comment_strategy_settings
  add column comments_per_post int not null default 10 check (comments_per_post between 3 and 30);
comment on column public.comment_strategy_settings.comments_per_post is
  'Comments bought on each picked post, the planted story included (her reply is not bought). Set on the Comment Strategy page (Garreth, 2026-12-21).';

alter table public.comment_sets
  add column strategy_check_id bigint unique references public.comment_strategy_checks (id) on delete set null,
  add column planted_story_id  bigint references public.story_bank (id) on delete set null,
  add column strategy_note     text,
  add column reply_status      text check (reply_status in ('todo', 'done', 'skipped')),
  add column reply_done_at     timestamptz,
  add column reply_done_by     text,
  add column comment_story_id  bigint references public.story_bank (id) on delete set null,
  add column decided_at        timestamptz,
  add column decided_by        text;
comment on column public.comment_sets.strategy_check_id is 'Comment Strategy: the first-hour check that picked this post. Null for sets made on the Comment Generator.';
comment on column public.comment_sets.planted_story_id is 'Comment Strategy: the story-bank story the planted comment retells.';
comment on column public.comment_sets.strategy_note is 'Comment Strategy: why the set was not bought yet (budget, wallet), in plain words.';
comment on column public.comment_sets.reply_status is 'Comment Strategy: her reply to the planted comment on the To-do. todo once the planted comment shows under the post.';
comment on column public.comment_sets.decided_at is 'Comment Strategy: when the set was approved or turned down on the To-do. Nothing is bought before it is approved.';
comment on column public.comment_sets.comment_story_id is 'Comment Strategy: the planted comment, saved back to the story bank once it was live (CS-09).';

alter table public.comment_set_items drop constraint comment_set_items_kind_check;
alter table public.comment_set_items add constraint comment_set_items_kind_check
  check (kind in ('real', 'conversation', 'challenge', 'her_reply', 'planted_story'));

-- story_lanes.lane must be a content type, so the lane is registered first, switched off the way the paused
-- Character 6 lanes are (comparison_carousel, viral_theories): not active, paused, 0 a week, never handed to the
-- poster, so the Smart Scheduler, Inventory and the cadence editor leave it alone. Its "source" is comment_sets,
-- a real table: some database functions loop over every lane's table (match_content_id), and comment_sets has no
-- caption column, so they skip it. The Comment reply videos (CS-10) will get their own table when built.
insert into public.content_type_registry (content_type, display_name, source_table, source_id_column, character,
    media_shape, ig_endpoint, tt_task_type, active, lifecycle, lifecycle_changed_at, lifecycle_note,
    unified_poster_active, cadence_per_week, cadence_ceiling_per_week, audit_fields)
values ('comment_reply', 'Comment reply', 'comment_sets', 'id', 'Character 6',
    'video', 'instagramPubReels', 1, false, 'paused', now(),
    'Added 2026-12-21 for the Comment Strategy: holds the stories planted as comments, so they count as used. Not a posting lane yet; the Comment reply videos (CS-10) are not built.',
    false, 0, 0, '{"caption": [], "text_hook": [], "transcript": [], "on_screen_text": []}'::jsonb)
on conflict (content_type) do nothing;

insert into public.story_lanes (lane, display_name, brief, slide_count, active) values
  ('comment_reply', 'Comment reply',
   'A story planted as a comment under a picked post (Comment Strategy), and the Comment reply post made from it later. Listed so its stories count as used; the Story Research Agent does not pick for it.',
   1, false)
on conflict (lane) do nothing;

-- The story to plant: unused, not rejected, a real story (not a one-liner), the same theme as the post's own
-- story when the post has one, the best judged first.
create function public.comment_strategy_pick_story(p_content_type text, p_content_id text)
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
    and b.id <> coalesce((select sid from post_story), -1)
    and not exists (select 1 from story_uses u where u.story_id = b.id and u.status in ('reserved', 'used'))
    and not exists (select 1 from comment_sets s where s.planted_story_id = b.id)
  order by (b.theme = t.theme) desc nulls last, (coalesce(b.judge_score, 0) >= 7) desc, b.judge_score desc nulls last, random()
  limit 1;
$$;

-- A picked post's comment set. Returns the set, or null when there is nothing to do (not picked, not in the
-- buying phase, already has one). A post already bought from the Comment Generator is linked, never bought again.
create function public.comment_strategy_seed(p_check bigint)
returns uuid language plpgsql set search_path = public as $$
declare
  c         comment_strategy_checks%rowtype;
  v_ct      text;
  v_cid     text;
  v_profile text;
  v_story   bigint;
  v_set     uuid;
  v_target  int;
begin
  select * into c from comment_strategy_checks where id = p_check for update;
  if not found or not c.picked or c.phase <> 'buying' or c.comment_set_id is not null then
    return null;
  end if;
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
      c.permalink, (c.posted_at at time zone 'America/New_York')::date, c.pick_reason, 'comments', 'writing',
      'comment strategy', 0, v_target, c.id, v_story)
  on conflict (content_type, content_id, platform) do update set
    status = 'writing', test_group = 'comments', batch_id = null, requested_by = 'comment strategy',
    regenerate_positions = null, claimed_at = null, attempts = 0, writer_error = null, post_id = excluded.post_id,
    post_url = coalesce(s.post_url, excluded.post_url), comment_target = excluded.comment_target,
    pick_reason = excluded.pick_reason, strategy_check_id = excluded.strategy_check_id, planted_story_id = excluded.planted_story_id,
    decided_at = null, decided_by = null, updated_at = now()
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

-- Every picked post still waiting for its set, while buying is on. Only posts from the last 12 hours: comments
-- are meant to land while the post is still being pushed. Returns how many sets were asked for.
create function public.comment_strategy_seed_due()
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
    where c.picked and c.phase = 'buying' and c.status = 'checked' and c.comment_set_id is null
      and c.posted_at > now() - interval '12 hours'
    order by c.posted_at
  loop
    if comment_strategy_seed(r.id) is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Turns buying on the day the test week ends, once. True when it did.
create function public.comment_strategy_start_buying()
returns boolean language plpgsql set search_path = public as $$
begin
  update comment_strategy_settings
     set buying_on = true, buying_started_at = now(), updated_at = now(), updated_by = 'test week ended'
   where not buying_on and buying_started_at is null and test_weeks_end is not null
     and (now() at time zone 'America/New_York')::date >= test_weeks_end;
  return found;
end $$;

-- Approved sets of picked posts, ready to buy, with what has been spent this week (Monday to Sunday, New York).
create function public.comment_strategy_orders_due()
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
  where st.buying_on and c.picked and s.status = 'approved' and s.order_status is null
    and c.posted_at > now() - interval '24 hours'
  order by c.posted_at;
$$;

-- Once the delivery check sees the planted story under the post: her reply goes on the To-do (CS-08), the
-- planted comment goes back to the story bank for its Comment reply post, held for that lane, and the story it
-- came from is marked used (CS-09). Runs at most once per set.
create function public.comment_strategy_after_check(p_set uuid)
returns void language plpgsql set search_path = public as $$
declare
  s      comment_sets%rowtype;
  v_item comment_set_items%rowtype;
  v_new  bigint;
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

  insert into story_bank (source_url, platform, kind, parent_url, text, status, routed_to, found_by, theme)
  select coalesce(s.post_url, 'instagram') || '#planted-' || coalesce(v_item.platform_comment_id, v_item.id::text),
    'instagram', 'comment', s.post_url, v_item.text, 'approved', array['comment_reply'], 'comment strategy', o.theme
  from (select 1) one
  left join story_bank o on o.id = s.planted_story_id
  on conflict (source_url) do nothing
  returning id into v_new;
  if v_new is not null then
    insert into story_uses (story_id, lane, status, deck_ref, note)
    values (v_new, 'comment_reply', 'reserved', s.id::text, 'Planted comment, live under ' || coalesce(s.post_url, s.post_id));
  end if;
  update story_uses set status = 'used', used_at = now()
   where story_id = s.planted_story_id and lane = 'comment_reply' and deck_ref = s.id::text and status = 'reserved';

  update comment_sets set comment_story_id = v_new,
    reply_status = case when exists (select 1 from comment_set_items i where i.set_id = p_set and i.kind = 'her_reply') then 'todo' end,
    updated_at = now()
  where id = p_set;
end $$;

-- Her reply ticked on the To-do: done, skipped, or back to to-do. False when there is no reply to tick.
create function public.comment_strategy_reply_mark(p_set uuid, p_status text, p_by text)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_status not in ('todo', 'done', 'skipped') then
    return false;
  end if;
  update comment_sets
     set reply_status = p_status,
         reply_done_at = case when p_status = 'todo' then null else now() end,
         reply_done_by = case when p_status = 'todo' then null else p_by end,
         updated_at = now()
   where id = p_set and reply_status is not null;
  return found;
end $$;

-- Yurie's yes or no on a picked post's comments, from the To-do (Garreth, 2026-12-21). approve: bought by the next
-- tick while buying is on and the post is under a day old; skip: never bought; undo: back to waiting for her, only
-- while nothing was ordered. False when the set is not in a state for that.
create function public.comment_strategy_approve(p_set uuid, p_action text, p_by text)
returns boolean language plpgsql set search_path = public as $$
begin
  if p_action = 'approve' then
    update comment_sets set status = 'approved', approved_at = now(), approved_by = p_by, decided_at = now(), decided_by = p_by,
      strategy_note = null, updated_at = now()
     where id = p_set and strategy_check_id is not null and status = 'drafted' and order_status is null;
  elsif p_action = 'skip' then
    update comment_sets set status = 'skipped', decided_at = now(), decided_by = p_by, updated_at = now()
     where id = p_set and strategy_check_id is not null and status = 'drafted' and order_status is null;
  elsif p_action = 'undo' then
    update comment_sets set status = 'drafted', approved_at = null, approved_by = null, decided_at = null, decided_by = null,
      updated_at = now()
     where id = p_set and strategy_check_id is not null and status in ('approved', 'skipped') and order_status is null;
  else
    return false;
  end if;
  return found;
end $$;

-- The delivery check reads approved sets too (from before the dashboard could buy, they were bought by hand). A
-- picked post's set approved on the To-do but not bought yet is left out: nothing is under the post to look for.
create or replace function public.comment_sets_to_check()
returns table(set_id uuid, content_type text, content_id text, post_url text, status text, items jsonb)
language sql stable set search_path = public as $$
  select s.id, s.content_type, s.content_id, coalesce(s.post_url, d.post_url), s.status,
    (select jsonb_agg(jsonb_build_object('position', i.position, 'text', i.text, 'kind', i.kind, 'status', i.status) order by i.position)
       from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply')
  from comment_sets s
  left join lateral (
    select pd.post_url from post_deliveries pd
    where pd.source_id = s.content_id and pd.content_type = s.content_type and pd.post_url ilike '%instagram.com%'
    order by pd.created_at desc limit 1) d on true
  where s.test_group = 'comments' and s.status in ('approved', 'ordered', 'delivered')
    and not (s.strategy_check_id is not null and s.order_status is null)
    and coalesce(s.ordered_at::date, s.posting_date) >= (now() at time zone 'America/New_York')::date - 3
    and coalesce(s.post_url, d.post_url) ilike '%instagram.com%';
$$;

-- The delivery check (n8n, every 2 hours) now hands a picked post's set on to the step above.
create or replace function public.comment_set_record_check(p_set uuid, p_post_url text, p_seen jsonb, p_total int, p_real int)
returns void language plpgsql set search_path = public as $$
declare v_seen int := coalesce(jsonb_array_length(p_seen), 0);
begin
  update comment_set_items i set status = 'delivered', platform_comment_id = x.comment_id, likes = x.likes,
    seen_at = coalesce(i.seen_at, now())
  from jsonb_to_recordset(coalesce(p_seen, '[]'::jsonb)) as x(position int, comment_id text, likes int)
  where i.set_id = p_set and i.position = x.position;
  if v_seen > 0 then
    -- Once some of ours show, the ones that do not are missing (hidden by Instagram or never delivered).
    update comment_set_items i set status = 'missing'
    where i.set_id = p_set and i.kind <> 'her_reply' and i.status = 'planned'
      and exists (select 1 from comment_sets s where s.id = p_set and s.first_seen_at < now() - interval '3 hours');
  end if;
  update comment_sets s set post_url = coalesce(s.post_url, p_post_url), last_checked_at = now(),
    comments_total = p_total, comments_real = p_real,
    first_seen_at = case when v_seen > 0 then coalesce(s.first_seen_at, now()) else s.first_seen_at end,
    status = case when v_seen > 0 then 'delivered' else s.status end, updated_at = now()
  where s.id = p_set;
  perform comment_strategy_after_check(p_set);
end $$;

-- The writer is told about the planted story (its text, to retell) and whether the set is a Comment Strategy
-- set. A post with no story and no row in unified_posts is described by its caption from the first-hour check.
drop function if exists public.comment_sets_claim(int);
create function public.comment_sets_claim(p_limit int default 9)
returns table(set_id uuid, content_type text, content_id text, platform text, geelark_profile text, username text,
  posting_date date, post_text text, caption text, story_platform text, story_kind text, story_source_url text,
  story_parent_url text, reaction_me_too text[], reaction_questions text[], reaction_pushback text[],
  reaction_hot_moments text[], story_id bigint, saved_comments jsonb, used_texts text[], regenerate_positions int[],
  current_items jsonb, comment_target int, strategy boolean, planted_story_id bigint, planted_story_text text)
language sql volatile set search_path = public as $$
  with picked as (
    select s.id from comment_sets s
    where s.status = 'writing' and (s.claimed_at is null or s.claimed_at < now() - interval '15 minutes')
    order by s.updated_at limit greatest(1, least(p_limit, 30)) for update skip locked
  ),
  claimed as (
    update comment_sets s set claimed_at = now(), attempts = s.attempts + 1
    from picked where s.id = picked.id
    returning s.*
  ),
  ctx as (
    select c.*,
      coalesce(w.story_id, su.story_id) as sid,
      case c.content_type
        when 'story_wall_video' then w.story_text
        when 'divorce_recovery' then (select concat_ws(E'\n', d.slide_1, case when d.his_text is not null then 'His text: ' || d.his_text end,
          d.slide_2, d.slide_3, d.slide_4, d.slide_5, d.slide_6, d.slide_7, d.slide_8, d.slide_9) from divorce_recovery_carousel d where d.carousel_id = c.content_id)
      end as own_text,
      coalesce((select up.caption from unified_posts up where up.content_id = c.content_id order by (lower(up.platform) = c.platform) desc limit 1),
        (select ck.caption from comment_strategy_checks ck where ck.id = c.strategy_check_id)) as ucaption
    from claimed c
    left join story_wall_posts w on c.content_type = 'story_wall_video' and w.content_id = c.content_id
    left join lateral (select x.story_id from story_uses x where x.lane = c.content_type and x.deck_ref = c.content_id and x.status = 'used'
      order by x.used_at desc nulls last limit 1) su on true
  )
  select x.id, x.content_type, x.content_id, x.platform, x.geelark_profile, coalesce(x.account_handle, x.username), x.posting_date,
    coalesce(nullif(x.own_text, ''), nullif(concat_ws(E'\n', b.title, b.text), ''), x.ucaption, ''),
    x.ucaption, b.platform, b.kind, b.source_url, b.parent_url,
    b.reaction_me_too, b.reaction_questions, b.reaction_pushback, b.reaction_hot_moments, x.sid,
    (select jsonb_agg(jsonb_build_object('text', r.text, 'likes', r.likes, 'is_reply', r.is_reply) order by r.likes desc nulls last)
       from (select r0.text, r0.likes, r0.is_reply from story_reactions r0 where r0.story_id = x.sid order by r0.likes desc nulls last limit 40) r),
    (select array_agg(distinct coalesce(i.source_text, i.text))
       from comment_sets s2 join comment_set_items i on i.set_id = s2.id
       where x.sid is not null and s2.id <> x.id and i.kind <> 'her_reply'
         and (exists (select 1 from story_wall_posts w2 where s2.content_type = 'story_wall_video' and w2.content_id = s2.content_id and w2.story_id = x.sid)
           or exists (select 1 from story_uses u2 where u2.lane = s2.content_type and u2.deck_ref = s2.content_id and u2.story_id = x.sid))),
    x.regenerate_positions,
    case when x.regenerate_positions is not null then
      (select jsonb_agg(jsonb_build_object('position', i.position, 'kind', i.kind, 'text', i.text, 'source', i.source,
          'source_text', i.source_text, 'reply_to', i.reply_to, 'keep', not (i.position = any(x.regenerate_positions))) order by i.position)
         from comment_set_items i where i.set_id = x.id)
    end,
    x.comment_target,
    x.strategy_check_id is not null,
    x.planted_story_id,
    nullif(concat_ws(E'\n', p.title, p.text), '')
  from ctx x
  left join story_bank b on b.id = x.sid
  left join story_bank p on p.id = x.planted_story_id;
$$;

revoke all on function public.comment_strategy_pick_story(text, text), public.comment_strategy_seed(bigint),
  public.comment_strategy_seed_due(), public.comment_strategy_start_buying(), public.comment_strategy_orders_due(),
  public.comment_strategy_after_check(uuid), public.comment_strategy_reply_mark(uuid, text, text),
  public.comment_strategy_approve(uuid, text, text), public.comment_sets_to_check(),
  public.comment_set_record_check(uuid, text, jsonb, int, int), public.comment_sets_claim(int)
  from public, anon, authenticated;
grant execute on function public.comment_strategy_pick_story(text, text), public.comment_strategy_seed(bigint),
  public.comment_strategy_seed_due(), public.comment_strategy_start_buying(), public.comment_strategy_orders_due(),
  public.comment_strategy_after_check(uuid), public.comment_strategy_reply_mark(uuid, text, text),
  public.comment_strategy_approve(uuid, text, text), public.comment_sets_to_check(),
  public.comment_set_record_check(uuid, text, jsonb, int, int), public.comment_sets_claim(int)
  to service_role;

select mcp.sync_grants();
