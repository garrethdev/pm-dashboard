-- 2026-11-28. TikTok turns off Promote on a post whose song is not cleared for
-- business use. Applied to story-finder on 2026-11-28 as two migrations
-- (music_library_tiktok_commerce_cleared, womens_complaints_pick_music_cleared_first).
-- The flag values were filled by hand the same day (see CHANGELOG).

alter table public.music_library
  add column if not exists tiktok_commerce_cleared boolean,
  add column if not exists tiktok_commerce_checked_at timestamptz;
comment on column public.music_library.tiktok_commerce_cleared is
  'TikTok has_commerce_right for this sound. true = cleared for business use, so a post using it can be promoted; false = not cleared, Promote is turned off; null = not checked yet. Set from the TikTok song page (ScrapeCreators /v1/tiktok/song) or from our own posts. 2026-11-28.';
comment on column public.music_library.tiktok_commerce_checked_at is 'When tiktok_commerce_cleared was last read from TikTok.';
alter table public.music_trend_watch
  add column if not exists tiktok_commerce_cleared boolean;
comment on column public.music_trend_watch.tiktok_commerce_cleared is 'TikTok has_commerce_right for the sound, read during the weekly refresh. 2026-11-28.';

-- Women's Complaints: the 10 newest trend songs that are cleared, falling back
-- to the 10 newest trend songs when none are.
create or replace function public.trg_womens_complaints_pick_music()
 returns trigger
 language plpgsql
as $function$
declare s record;
begin
  if new.music is null then
    select m.id, m.title, m.artist into s
    from (select id, title, artist from public.music_library
          where added_by = 'music_trend_refresh' and is_active
            and (tiktok_commerce_cleared is true
                 or not exists (select 1 from public.music_library c
                                where c.added_by = 'music_trend_refresh' and c.is_active
                                  and c.tiktok_commerce_cleared is true))
          order by created_at desc limit 10) m
    order by (select count(*) from public.womens_complaints_carousel w where w.music_library_id = m.id), random()
    limit 1;
    if found then
      new.music := s.title || ' - ' || s.artist;
      new.music_library_id := s.id;
    end if;
  end if;
  return new;
end $function$;
