-- Whose turn it is (comments or control) now follows the account's nearest EARLIER post, not its latest set.
-- Before, a set that failed the writer's check and was written again on a later run took its turn from a
-- later-dated post and flipped to control (seen 2026-11-28 on SW-036 and SW-042). The date of that earlier
-- set is returned too, so the workflow can tell it from a turn it gave out earlier in the same run.
drop function if exists public.comment_set_candidates(int);
create function public.comment_set_candidates(p_days_ahead int default 3)
returns table(content_type text, content_id text, geelark_profile text, username text, posting_date date, posting_time text,
  post_text text, caption text, story_platform text, story_kind text, story_source_url text, story_parent_url text,
  reaction_me_too text[], reaction_questions text[], reaction_pushback text[], reaction_hot_moments text[],
  last_group text, last_group_date date)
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
    lg.test_group, lg.posting_date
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