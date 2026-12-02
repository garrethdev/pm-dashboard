-- Comment Generator (asked for in a session on 2026-12-01). Comment sets are now made on demand from the
-- dashboard instead of every hour by the robot: someone picks posted posts, the n8n writer is woken, each set
-- shows up on a batch page, and it can be bought on SocialFlared from there. No approval step (same session).
--
-- comment_batches  one row per press of Generate, so the batch page knows which sets belong to it.
-- comment_sets     gains the post it is for (platform post id, link, handle), who asked, the slots to rewrite
--                  when only some comments are regenerated, the writer's claim and error, and the order.
--                  New statuses: writing (queued or being written), failed (the writer gave up), ordered.
create table if not exists public.comment_batches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by text
);
comment on table public.comment_batches is 'One row per press of Generate on the Comment Generator page.';
alter table public.comment_batches enable row level security;
revoke all on table public.comment_batches from anon, authenticated;

alter table public.comment_sets
  add column batch_id uuid references public.comment_batches(id) on delete set null,
  add column post_id text,
  add column account_handle text,
  add column requested_by text,
  add column regenerate_positions int[],
  add column claimed_at timestamptz,
  add column attempts int not null default 0,
  add column writer_error text,
  add column order_status text check (order_status in ('placing', 'placed')),
  add column order_id text,
  add column order_service_id int,
  add column order_premium boolean,
  add column order_quantity int,
  add column order_cost numeric(10, 2),
  add column ordered_at timestamptz,
  add column ordered_by text;
alter table public.comment_sets drop constraint comment_sets_status_check;
alter table public.comment_sets add constraint comment_sets_status_check
  check (status in ('writing', 'drafted', 'failed', 'approved', 'ordered', 'delivered', 'skipped', 'control'));
create index if not exists comment_sets_batch_idx on public.comment_sets (batch_id);
create index if not exists comment_sets_writing_idx on public.comment_sets (status) where status = 'writing';
comment on column public.comment_sets.regenerate_positions is 'Set while writing: only these comment positions are rewritten, the rest are kept. Empty = write the whole set.';

-- The posts the Generate list offers: every post with numbers from the last p_days days on the three platforms,
-- with its account, phone, content type and any comment set it already has.
create or replace function public.comment_post_list(p_days int default 7)
returns table(platform text, post_id text, post_url text, posted_at timestamptz, account_handle text, geelark_profile text,
  phone text, content_type text, content_id text, caption text, views bigint, likes bigint, comments bigint, shares bigint,
  engagement bigint, set_id uuid, set_status text, set_comments int)
language sql stable set search_path = public as $$
  with perf as (
    select 'instagram'::text as platform, p.post_id, p.post_url, p.posted_at, p.account, p.carousel_id, p.caption_snippet,
      p.views::bigint as views, p.likes::bigint as likes, p.comments::bigint as comments, p.shares::bigint as shares, p.total_engagement::bigint as engagement
    from post_performance p where p.posted_at > now() - make_interval(days => greatest(1, least(p_days, 60)))
    union all
    select 'tiktok', p.post_id, p.post_url, p.posted_at, p.account, p.carousel_id, p.caption_snippet,
      p.views::bigint, p.likes::bigint, p.comments::bigint, p.shares::bigint, p.total_engagement::bigint
    from tt_post_performance p where p.posted_at > now() - make_interval(days => greatest(1, least(p_days, 60)))
    union all
    select 'facebook', p.post_id, p.post_url, p.posted_at, p.account, p.carousel_id, p.caption_snippet,
      p.views::bigint, p.likes::bigint, p.comments::bigint, p.shares::bigint, p.total_engagement::bigint
    from fb_post_performance p where p.posted_at > now() - make_interval(days => greatest(1, least(p_days, 60)))
  ),
  keyed as (
    select f.*, coalesce(u.content_type, 'unlinked') as ctype, coalesce(f.carousel_id, f.post_id) as cid, u.caption as ucaption
    from perf f
    left join lateral (
      select up.content_type, up.caption from unified_posts up where f.carousel_id is not null and up.content_id = f.carousel_id
      order by (lower(up.platform) = f.platform) desc limit 1) u on true
  )
  select k.platform, k.post_id, k.post_url, k.posted_at, k.account, a.geelark_profile, d.name, k.ctype, k.cid,
    coalesce(nullif(k.ucaption, ''), k.caption_snippet), k.views, k.likes, k.comments, k.shares, k.engagement,
    s.id, s.status, (select count(*)::int from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply')
  from keyed k
  left join lateral (
    select ac.geelark_profile, ac.device_id from accounts ac
    where lower(ac.username) = lower(k.account) and lower(ac.platform) = k.platform limit 1) a on true
  left join devices d on d.id = a.device_id
  left join comment_sets s on s.content_type = k.ctype and s.content_id = k.cid and s.platform = k.platform
  order by k.posted_at desc;
$$;

-- Press of Generate: one batch, and a set queued for writing for each post. A post whose set was already
-- ordered is left as it is. p_posts: [{platform, post_id, post_url, account_handle, geelark_profile,
-- content_type, content_id, posted_at}]. Returns the batch id.
create or replace function public.comment_sets_request(p_posts jsonb, p_by text)
returns uuid language plpgsql set search_path = public as $$
declare v_batch uuid;
begin
  insert into comment_batches (created_by) values (p_by) returning id into v_batch;
  insert into comment_sets as s (content_type, content_id, platform, geelark_profile, username, account_handle, post_id,
      post_url, posting_date, pick_reason, test_group, status, batch_id, requested_by, attempts)
  select x.content_type, x.content_id, x.platform, x.geelark_profile, x.account_handle, x.account_handle, x.post_id,
      x.post_url, (x.posted_at at time zone 'America/New_York')::date, 'picked', 'comments', 'writing', v_batch, p_by, 0
  from jsonb_to_recordset(coalesce(p_posts, '[]'::jsonb)) as x(platform text, post_id text, post_url text, account_handle text,
      geelark_profile text, content_type text, content_id text, posted_at timestamptz)
  where x.platform in ('instagram', 'tiktok', 'facebook') and coalesce(x.content_id, '') <> '' and coalesce(x.content_type, '') <> ''
  on conflict (content_type, content_id, platform) do update set
    status = 'writing', test_group = 'comments', batch_id = v_batch, requested_by = p_by, regenerate_positions = null,
    claimed_at = null, attempts = 0, writer_error = null, post_id = excluded.post_id,
    post_url = coalesce(excluded.post_url, s.post_url), account_handle = excluded.account_handle,
    geelark_profile = coalesce(excluded.geelark_profile, s.geelark_profile), updated_at = now()
  where s.order_status is null and s.status not in ('ordered', 'delivered');
  return v_batch;
end $$;

-- Regenerate: whole sets (p_positions empty) or, for one set, only the given comment positions.
create or replace function public.comment_sets_regenerate(p_sets uuid[], p_positions int[] default null)
returns int language plpgsql set search_path = public as $$
declare v_n int;
begin
  update comment_sets s set status = 'writing', claimed_at = null, attempts = 0, writer_error = null, updated_at = now(),
    regenerate_positions = case when coalesce(array_length(p_positions, 1), 0) > 0 and array_length(p_sets, 1) = 1 then p_positions end
  where s.id = any(p_sets) and s.order_status is null and s.status in ('drafted', 'failed', 'approved');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- For the n8n writer: takes up to p_limit queued sets (claimed for 15 minutes, so two runs never write the same
-- one) with everything the writer needs: the post's words, the source story and its saved real comments, the
-- comments already used on other posts from that story, and, when only some are rewritten, the set's current
-- comments with keep = false on the ones to rewrite.
create or replace function public.comment_sets_claim(p_limit int default 9)
returns table(set_id uuid, content_type text, content_id text, platform text, geelark_profile text, username text,
  posting_date date, post_text text, caption text, story_platform text, story_kind text, story_source_url text,
  story_parent_url text, reaction_me_too text[], reaction_questions text[], reaction_pushback text[],
  reaction_hot_moments text[], story_id bigint, saved_comments jsonb, used_texts text[], regenerate_positions int[],
  current_items jsonb)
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
      (select up.caption from unified_posts up where up.content_id = c.content_id order by (lower(up.platform) = c.platform) desc limit 1) as ucaption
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
    end
  from ctx x
  left join story_bank b on b.id = x.sid;
$$;

-- The writer saves a set: the whole set, or, when regenerate_positions was set, only the positions it sends back
-- (the ones asked for, plus her reply when the comment it answers was replaced).
create or replace function public.comment_set_save(p_set uuid, p_items jsonb, p_notes text, p_run text)
returns void language plpgsql set search_path = public as $$
declare v_pos int[];
begin
  select regenerate_positions into v_pos from comment_sets where id = p_set for update;
  if v_pos is null then
    delete from comment_set_items where set_id = p_set;
  else
    delete from comment_set_items where set_id = p_set
      and position in (select (e ->> 'position')::int from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e);
  end if;
  insert into comment_set_items (set_id, position, kind, text, reply_to, source, source_text)
  select p_set, x.position, x.kind, x.text, x.reply_to, x.source, x.source_text
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(position int, kind text, text text, reply_to int, source text, source_text text);
  update comment_sets set status = 'drafted', claimed_at = null, regenerate_positions = null, writer_error = null,
    writer_notes = p_notes, writer_run = p_run, updated_at = now()
  where id = p_set;
end $$;

-- The writer could not make a set pass its check: it is queued again, and after three tries it is marked failed.
create or replace function public.comment_set_fail(p_set uuid, p_error text)
returns text language plpgsql set search_path = public as $$
declare v_status text;
begin
  update comment_sets set claimed_at = null, writer_error = left(p_error, 1000), updated_at = now(),
    status = case when attempts >= 3 then 'failed' else 'writing' end
  where id = p_set and status = 'writing'
  returning status into v_status;
  return v_status;
end $$;

-- Buying on SocialFlared, in two steps so a double click can never order twice: begin marks the set as being
-- ordered (only when nothing is ordered yet), then record saves the order or, without an order id, undoes the mark.
create or replace function public.comment_set_order_begin(p_set uuid)
returns boolean language plpgsql set search_path = public as $$
declare v_n int;
begin
  update comment_sets set order_status = 'placing', updated_at = now()
  where id = p_set and order_status is null and status in ('drafted', 'approved');
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

create or replace function public.comment_set_order_record(p_set uuid, p_order_id text, p_service int, p_premium boolean,
  p_quantity int, p_cost numeric, p_by text)
returns void language plpgsql set search_path = public as $$
begin
  if coalesce(p_order_id, '') = '' then
    update comment_sets set order_status = null, updated_at = now() where id = p_set and order_status = 'placing';
    return;
  end if;
  update comment_sets set order_status = 'placed', order_id = p_order_id, order_service_id = p_service, order_premium = p_premium,
    order_quantity = p_quantity, order_cost = p_cost, ordered_at = now(), ordered_by = p_by, status = 'ordered', updated_at = now()
  where id = p_set;
end $$;

-- The delivery check now also reads sets bought from the dashboard (status ordered), by their own link.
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
    and coalesce(s.ordered_at::date, s.posting_date) >= (now() at time zone 'America/New_York')::date - 3
    and coalesce(s.post_url, d.post_url) ilike '%instagram.com%';
$$;

revoke all on function public.comment_post_list(int), public.comment_sets_request(jsonb, text),
  public.comment_sets_regenerate(uuid[], int[]), public.comment_sets_claim(int), public.comment_set_save(uuid, jsonb, text, text),
  public.comment_set_fail(uuid, text), public.comment_set_order_begin(uuid),
  public.comment_set_order_record(uuid, text, int, boolean, int, numeric, text), public.comment_sets_to_check()
  from public, anon, authenticated;
grant execute on function public.comment_post_list(int), public.comment_sets_request(jsonb, text),
  public.comment_sets_regenerate(uuid[], int[]), public.comment_sets_claim(int), public.comment_set_save(uuid, jsonb, text, text),
  public.comment_set_fail(uuid, text), public.comment_set_order_begin(uuid),
  public.comment_set_order_record(uuid, text, int, boolean, int, numeric, text), public.comment_sets_to_check()
  to service_role;
