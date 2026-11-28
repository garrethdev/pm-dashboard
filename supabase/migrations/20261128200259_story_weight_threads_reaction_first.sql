-- Weight videos already saved whose comment threads have not had the deep read yet. Reaction videos first
-- (found by a weight search, or a caption about what people said or did), then most commented.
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
  order by (p.found_by like 'weight: %' or p.text ~* '(said|told|people|\mmom\M|mother|husband|\mex\M|family|friend|comments|reaction|treat)') desc,
    p.comments desc nulls last
  limit greatest(0, least(p_limit, 100));
$$;