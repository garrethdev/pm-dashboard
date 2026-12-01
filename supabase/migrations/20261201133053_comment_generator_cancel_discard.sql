-- Comment Generator, second pass (asked for in a session on 2026-12-01, after a first look at the page).
-- 1. Cancel and Discard on the batch page. comment_set_cancel stops a set that is still being written: one that
--    already had comments goes back to them, a new one is removed. comment_set_discard removes a written set that
--    was not bought. comment_set_save now saves only a set that is still being written, so a writer run that was
--    already under way cannot bring a cancelled or discarded set back.
-- 2. Account search by name: comment_post_list also returns the account's display name (accounts.display_name),
--    so it is dropped and created again.
drop function if exists public.comment_post_list(int);
create function public.comment_post_list(p_days int default 7)
returns table(platform text, post_id text, post_url text, posted_at timestamptz, account_handle text, display_name text, geelark_profile text,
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
  select k.platform, k.post_id, k.post_url, k.posted_at, k.account, a.display_name, a.geelark_profile, d.name, k.ctype, k.cid,
    coalesce(nullif(k.ucaption, ''), k.caption_snippet), k.views, k.likes, k.comments, k.shares, k.engagement,
    s.id, s.status, (select count(*)::int from comment_set_items i where i.set_id = s.id and i.kind <> 'her_reply')
  from keyed k
  left join lateral (
    select ac.geelark_profile, ac.device_id, ac.display_name from accounts ac
    where lower(ac.username) = lower(k.account) and lower(ac.platform) = k.platform limit 1) a on true
  left join devices d on d.id = a.device_id
  left join comment_sets s on s.content_type = k.ctype and s.content_id = k.cid and s.platform = k.platform
  order by k.posted_at desc;
$$;

create or replace function public.comment_set_save(p_set uuid, p_items jsonb, p_notes text, p_run text)
returns void language plpgsql set search_path = public as $$
declare v_pos int[]; v_status text;
begin
  select regenerate_positions, status into v_pos, v_status from comment_sets where id = p_set for update;
  -- Cancelled, discarded or already saved by another run: nothing to save.
  if not found or v_status <> 'writing' then
    return;
  end if;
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

-- Cancel while writing: a set with comments from before (a regenerate) keeps them; a new one is removed.
-- Returns 'kept', 'removed', or null when the set was not being written.
create or replace function public.comment_set_cancel(p_set uuid)
returns text language plpgsql set search_path = public as $$
declare v_items int; v_n int;
begin
  perform 1 from comment_sets where id = p_set and status = 'writing' and order_status is null for update;
  if not found then
    return null;
  end if;
  select count(*) into v_items from comment_set_items where set_id = p_set;
  if v_items > 0 then
    update comment_sets set status = 'drafted', regenerate_positions = null, claimed_at = null, writer_error = null, updated_at = now()
    where id = p_set;
    return 'kept';
  end if;
  delete from comment_sets where id = p_set;
  get diagnostics v_n = row_count;
  return case when v_n = 1 then 'removed' end;
end $$;

-- Discard a written set that was not bought: the set and its comments are removed.
create or replace function public.comment_set_discard(p_set uuid)
returns boolean language plpgsql set search_path = public as $$
declare v_n int;
begin
  delete from comment_sets where id = p_set and order_status is null and status in ('drafted', 'approved', 'failed');
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.comment_post_list(int), public.comment_set_save(uuid, jsonb, text, text),
  public.comment_set_cancel(uuid), public.comment_set_discard(uuid) from public, anon, authenticated;
grant execute on function public.comment_post_list(int), public.comment_set_save(uuid, jsonb, text, text),
  public.comment_set_cancel(uuid), public.comment_set_discard(uuid) to service_role;
