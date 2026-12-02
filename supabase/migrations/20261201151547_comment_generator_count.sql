-- Comment Generator: how many comments to write (asked for in a session on 2026-12-01). Pressing Generate asks
-- for a number, 10 unless changed, from 5 to 30. Each set keeps its number (comment_target), so a regenerate
-- writes the same count; her own reply is extra. comment_sets_request takes the number per post, and
-- comment_sets_claim hands it to the n8n writer (so it is dropped and created again: its columns change).
alter table public.comment_sets add column comment_target int not null default 10 check (comment_target between 5 and 30);
comment on column public.comment_sets.comment_target is 'How many comments the set has (her reply not counted). Chosen when Generate is pressed; 10 by default.';

create or replace function public.comment_sets_request(p_posts jsonb, p_by text)
returns uuid language plpgsql set search_path = public as $$
declare v_batch uuid;
begin
  insert into comment_batches (created_by) values (p_by) returning id into v_batch;
  insert into comment_sets as s (content_type, content_id, platform, geelark_profile, username, account_handle, post_id,
      post_url, posting_date, pick_reason, test_group, status, batch_id, requested_by, attempts, comment_target)
  select x.content_type, x.content_id, x.platform, x.geelark_profile, x.account_handle, x.account_handle, x.post_id,
      x.post_url, (x.posted_at at time zone 'America/New_York')::date, 'picked', 'comments', 'writing', v_batch, p_by, 0,
      greatest(5, least(coalesce(x.count, 10), 30))
  from jsonb_to_recordset(coalesce(p_posts, '[]'::jsonb)) as x(platform text, post_id text, post_url text, account_handle text,
      geelark_profile text, content_type text, content_id text, posted_at timestamptz, count int)
  where x.platform in ('instagram', 'tiktok', 'facebook') and coalesce(x.content_id, '') <> '' and coalesce(x.content_type, '') <> ''
  on conflict (content_type, content_id, platform) do update set
    status = 'writing', test_group = 'comments', batch_id = v_batch, requested_by = p_by, regenerate_positions = null,
    claimed_at = null, attempts = 0, writer_error = null, post_id = excluded.post_id, comment_target = excluded.comment_target,
    post_url = coalesce(excluded.post_url, s.post_url), account_handle = excluded.account_handle,
    geelark_profile = coalesce(excluded.geelark_profile, s.geelark_profile), updated_at = now()
  where s.order_status is null and s.status not in ('ordered', 'delivered');
  return v_batch;
end $$;

drop function if exists public.comment_sets_claim(int);
create function public.comment_sets_claim(p_limit int default 9)
returns table(set_id uuid, content_type text, content_id text, platform text, geelark_profile text, username text,
  posting_date date, post_text text, caption text, story_platform text, story_kind text, story_source_url text,
  story_parent_url text, reaction_me_too text[], reaction_questions text[], reaction_pushback text[],
  reaction_hot_moments text[], story_id bigint, saved_comments jsonb, used_texts text[], regenerate_positions int[],
  current_items jsonb, comment_target int)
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
    end,
    x.comment_target
  from ctx x
  left join story_bank b on b.id = x.sid;
$$;

revoke all on function public.comment_sets_request(jsonb, text), public.comment_sets_claim(int) from public, anon, authenticated;
grant execute on function public.comment_sets_request(jsonb, text), public.comment_sets_claim(int) to service_role;
