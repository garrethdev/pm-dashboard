-- Comment sets built from the real comments of the post's source story (decided in session 2026-12-01).
-- Each comment now says where it came from: copied from a real comment, reworded from one, or written in the
-- same voice when the story had too few that fit. source_text keeps the real comment it came from.
-- comment_set_candidates also returns the story's saved real comments (story_reactions, most liked first) and
-- the comments already used on other posts made from the same story, so two accounts never post the same one.
alter table public.comment_set_items
  add column source text check (source in ('copied', 'reworded', 'written')),
  add column source_text text;
comment on column public.comment_set_items.source is 'copied = a real comment from the source story, word for word; reworded = a real one changed a little to fit; written = written in the same voice because no real one fit. Empty on sets written before 2026-12-01.';
comment on column public.comment_set_items.source_text is 'The real comment it was copied or reworded from.';

drop function if exists public.comment_set_candidates(int);
create function public.comment_set_candidates(p_days_ahead int default 3)
returns table(content_type text, content_id text, geelark_profile text, username text, posting_date date, posting_time text,
  post_text text, caption text, story_platform text, story_kind text, story_source_url text, story_parent_url text,
  reaction_me_too text[], reaction_questions text[], reaction_pushback text[], reaction_hot_moments text[],
  last_group text, last_group_date date, story_id bigint, saved_comments jsonb, used_texts text[])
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
    lg.test_group, lg.posting_date, p.story_id,
    (select jsonb_agg(jsonb_build_object('text', x.text, 'likes', x.likes, 'is_reply', x.is_reply) order by x.likes desc nulls last)
       from (select r.text, r.likes, r.is_reply from story_reactions r where r.story_id = p.story_id
             order by r.likes desc nulls last limit 40) x),
    (select array_agg(distinct coalesce(i.source_text, i.text))
       from comment_sets s2
       join story_wall_posts w on s2.content_type = 'story_wall_video' and w.content_id = s2.content_id
       join comment_set_items i on i.set_id = s2.id
       where p.story_id is not null and w.story_id = p.story_id and i.kind <> 'her_reply')
  from posts p
  join comment_pick_rules r on r.content_type = p.content_type and r.geelark_profile = p.geelark_profile and r.active
  left join story_bank b on b.id = p.story_id
  left join lateral (
    select s.test_group, s.posting_date from comment_sets s
    where s.geelark_profile = p.geelark_profile and s.posting_date <= p.posting_date
    order by s.posting_date desc, s.created_at desc limit 1) lg on true
  cross join today t
  where p.posting_date between t.d and t.d + greatest(0, least(p_days_ahead, 14))
    and not exists (select 1 from comment_sets s where s.content_type = p.content_type and s.content_id = p.content_id)
  order by p.posting_date, p.posting_time, p.content_id;
$$;
revoke all on function public.comment_set_candidates(int) from public, anon, authenticated;
grant execute on function public.comment_set_candidates(int) to service_role;