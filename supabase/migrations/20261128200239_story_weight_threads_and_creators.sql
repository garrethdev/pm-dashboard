-- Story Research Agent (n8n iW82SsE2IcVucaZY), 2026-11-28: more weight stories from TikTok comments.
-- Weight stories come from comment threads under videos that are about a weight-loss reaction (lex_hess,
-- thickjewishgirl: 5 of 6 or 7 kept comments about weight), not under general mother-in-law or divorce videos.

-- Weight videos already saved whose comment threads have not had the deep read yet, most commented first.
-- A weight video: found by a weight search or a followed weight creator, or its caption is about weight.
create or replace function public.story_weight_threads(p_limit int default 15)
returns table(source_url text, community text, text text, views bigint, comments bigint)
language sql stable set search_path = public as $$
  select p.source_url, p.community, p.text, p.views, p.comments
  from story_bank p
  where p.platform = 'tiktok' and p.kind = 'post' and p.source_url ~ '^https?://'
    and coalesce(p.views, 0) >= 30000 and coalesce(p.comments, 0) >= 50
    and (p.found_by like 'weight: %'
      or p.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|plus ?size|my body|lost \d+)')
    and not exists (select 1 from story_thread_reads r where r.parent_url = p.source_url)
  order by p.comments desc nulls last
  limit greatest(0, least(p_limit, 100));
$$;

-- Creators whose comment threads gave two or more weight stories scored 7+: the agent reads their other
-- weight videos (profile, most popular) so a strong thread leads to the creator's next one.
create or replace function public.story_weight_creators(p_limit int default 6)
returns table(community text, weight_stories bigint)
language sql stable set search_path = public as $$
  select c.community, count(*) as weight_stories
  from story_bank c
  where c.platform = 'tiktok' and c.kind = 'comment' and c.judge_score >= 7 and c.community is not null
    and c.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|gained|\mbelly\M|\mscale\M|my body|lost \d+)'
  group by c.community
  having count(*) >= 2
  order by count(*) desc, max(c.created_at) desc
  limit greatest(0, least(p_limit, 20));
$$;
revoke all on function public.story_weight_threads(int) from public, anon, authenticated;
revoke all on function public.story_weight_creators(int) from public, anon, authenticated;
grant execute on function public.story_weight_threads(int) to service_role;
grant execute on function public.story_weight_creators(int) to service_role;