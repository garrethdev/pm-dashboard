-- Tightened after the first run (2026-11-28). A weight search returned a general mother-in-law video whose
-- comments were mostly not about weight, and a mother-in-law creator counted as a weight creator from 2 of 27.
-- A weight video now needs a caption about weight, or a weight search find with no caption words of its own.
-- A weight creator needs at least 30% of their kept comment stories to be about weight.
create or replace function public.story_weight_threads(p_limit int default 15)
returns table(source_url text, community text, text text, views bigint, comments bigint)
language sql stable set search_path = public as $$
  select p.source_url, p.community, p.text, p.views, p.comments
  from story_bank p
  where p.platform = 'tiktok' and p.kind = 'post' and p.source_url ~ '^https?://'
    and coalesce(p.views, 0) >= 30000 and coalesce(p.comments, 0) >= 50
    and (p.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|plus ?size|my body|lost \d+)'
      or (p.found_by like 'weight: %' and btrim(regexp_replace(replace(coalesce(p.text, ''), '(no caption)', ''), '#\S+', '', 'g')) = ''))
    and not exists (select 1 from story_thread_reads r where r.parent_url = p.source_url)
  order by (p.found_by like 'weight: %' or p.text ~* '(said|told|people|\mmom\M|mother|husband|\mex\M|family|friend|comments|reaction|treat)') desc,
    p.comments desc nulls last
  limit greatest(0, least(p_limit, 100));
$$;
create or replace function public.story_weight_creators(p_limit int default 6)
returns table(community text, weight_stories bigint)
language sql stable set search_path = public as $$
  select c.community,
    count(*) filter (where c.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|gained|\mbelly\M|\mscale\M|my body|lost \d+)') as weight_stories
  from story_bank c
  where c.platform = 'tiktok' and c.kind = 'comment' and c.judge_score >= 7 and c.community is not null
  group by c.community
  having count(*) filter (where c.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|gained|\mbelly\M|\mscale\M|my body|lost \d+)') >= 2
    and count(*) filter (where c.text ~* '(weight|pounds|lbs|\mfat\M|fatter|chubby|skinny|\mdiet|gained|\mbelly\M|\mscale\M|my body|lost \d+)') >= 0.3 * count(*)
  order by 2 desc, max(c.created_at) desc
  limit greatest(0, least(p_limit, 20));
$$;