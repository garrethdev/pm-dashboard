-- Comment builder, phase 1 (Garreth, 2026-11-28). For posts we expect to take off, a set of custom comments is
-- written before the post goes out: some that simply look real, some that start a conversation, some that
-- challenge her. He approves the set; Yurie places the order by hand on SocialFlared (5 comments a post to start);
-- a check then reads the post's comments back. Every second picked post per account gets no comments (the
-- control group), so the effect can be measured.
create table if not exists public.comment_pick_rules (
  content_type text not null,
  geelark_profile text not null,
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now(),
  primary key (content_type, geelark_profile)
);
comment on table public.comment_pick_rules is 'Which lane and account pairs get a comment set written before posting. Edit rows to change the rule.';

create table if not exists public.comment_sets (
  id uuid primary key default gen_random_uuid(),
  content_type text not null,
  content_id text not null,
  geelark_profile text,
  username text,
  platform text not null default 'instagram',
  posting_date date,
  pick_reason text,
  test_group text not null default 'comments' check (test_group in ('comments', 'control')),
  status text not null default 'drafted' check (status in ('drafted', 'approved', 'delivered', 'skipped', 'control')),
  post_url text,
  approved_at timestamptz,
  approved_by text,
  first_seen_at timestamptz,
  last_checked_at timestamptz,
  comments_total integer,
  comments_real integer,
  writer_run text,
  writer_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (content_type, content_id, platform)
);
comment on table public.comment_sets is 'One row per picked post: its custom comment set (or control, with no comments), approval, and what the delivery check found.';

create table if not exists public.comment_set_items (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.comment_sets(id) on delete cascade,
  position integer not null,
  kind text not null check (kind in ('real', 'conversation', 'challenge', 'her_reply')),
  text text not null,
  reply_to integer,
  status text not null default 'planned' check (status in ('planned', 'delivered', 'missing')),
  platform_comment_id text,
  likes integer,
  seen_at timestamptz,
  unique (set_id, position)
);
comment on column public.comment_set_items.kind is 'real = simply looks real; conversation = starts a conversation; challenge = pushes back on her; her_reply = her own reply, posted from her account by hand.';

alter table public.comment_pick_rules enable row level security;
alter table public.comment_sets enable row level security;
alter table public.comment_set_items enable row level security;
revoke all on table public.comment_pick_rules, public.comment_sets, public.comment_set_items from anon, authenticated;

insert into public.comment_pick_rules (content_type, geelark_profile, note) values
  ('story_wall_video', 'Profile 9', 'trina_triumphs'), ('story_wall_video', 'Profile 87', 'sar.ahkellerxo'),
  ('story_wall_video', 'Profile 84', 'kathy_spd'), ('story_wall_video', 'Profile 64', 'nikki_wilsonxoxo'),
  ('divorce_recovery', 'Profile 84', 'kathy_spd'), ('divorce_recovery', 'Profile 9', 'trina_triumphs')
on conflict do nothing;

-- Posts that match a pick rule, are scheduled from yesterday to p_days_ahead days out, and have no set yet.
-- Carries what the writer needs: the words on the post, its caption, and what real readers said about the story.
create or replace function public.comment_set_candidates(p_days_ahead int default 3)
returns table(content_type text, content_id text, geelark_profile text, username text, posting_date date, posting_time text,
  post_text text, caption text, story_platform text, story_kind text, story_source_url text, story_parent_url text,
  reaction_me_too text[], reaction_questions text[], reaction_pushback text[], reaction_hot_moments text[], last_group text)
language sql stable set search_path = public as $$
  with today as (select (now() at time zone 'America/New_York')::date as d),
  posts as (
    select 'story_wall_video'::text as content_type, p.content_id, p.geelark_profile, p.posting_date::date as posting_date,
      p.posting_time::text as posting_time, p.story_text as post_text, p.caption, p.story_id
    from story_wall_posts p where p.posting_status in ('Ready', 'Posted')
    union all
    select 'divorce_recovery', d.carousel_id, d.geelark_profile, d.posting_date::date, d.posting_time::text,
      concat_ws(E'\n', d.slide_1, case when d.his_text is not null then 'His text: ' || d.his_text end, d.slide_2, d.slide_3,
        d.slide_4, d.slide_5, d.slide_6, d.slide_7, d.slide_8, d.slide_9), d.caption, null::bigint
    from divorce_recovery_carousel d where d.posting_status in ('Ready', 'Posted')
  )
  select p.content_type, p.content_id, p.geelark_profile,
    (select a.username from accounts a where a.geelark_profile = p.geelark_profile and lower(a.platform) = 'instagram' limit 1),
    p.posting_date, p.posting_time, p.post_text, p.caption, b.platform, b.kind, b.source_url, b.parent_url,
    b.reaction_me_too, b.reaction_questions, b.reaction_pushback, b.reaction_hot_moments,
    (select s.test_group from comment_sets s where s.geelark_profile = p.geelark_profile order by s.posting_date desc nulls last, s.created_at desc limit 1)
  from posts p
  join comment_pick_rules r on r.content_type = p.content_type and r.geelark_profile = p.geelark_profile and r.active
  left join story_bank b on b.id = p.story_id
  cross join today t
  where p.posting_date between t.d - 1 and t.d + greatest(0, least(p_days_ahead, 14))
    and not exists (select 1 from comment_sets s where s.content_type = p.content_type and s.content_id = p.content_id)
  order by p.posting_date, p.posting_time, p.content_id;
$$;

-- Approved sets whose comments should be showing: each with its Instagram link (from the set, or from the
-- To-do list's delivery record once Yurie adds it) and its comments. Only sets that have a link are returned.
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
  where s.test_group = 'comments' and s.status in ('approved', 'delivered')
    and s.posting_date >= (now() at time zone 'America/New_York')::date - 3
    and coalesce(s.post_url, d.post_url) is not null;
$$;

-- Save what one delivery check found. p_seen: [{position, comment_id, likes}] for the comments of ours that show.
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
end $$;

revoke all on function public.comment_set_candidates(int), public.comment_sets_to_check(), public.comment_set_record_check(uuid, text, jsonb, int, int) from public, anon, authenticated;
grant execute on function public.comment_set_candidates(int), public.comment_sets_to_check(), public.comment_set_record_check(uuid, text, jsonb, int, int) to service_role;