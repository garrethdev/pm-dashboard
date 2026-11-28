-- 2026-11-28. TikTok turns off Promote on a post whose song is not cleared for
-- business use. Applied to story-finder on 2026-11-28 as migration
-- music_library_tiktok_commerce_cleared. The flag values were filled by hand the
-- same day (see CHANGELOG). The flag is information only: pickers do not avoid
-- uncleared songs (Garreth, 2026-11-28).

alter table public.music_library
  add column if not exists tiktok_commerce_cleared boolean,
  add column if not exists tiktok_commerce_checked_at timestamptz;
comment on column public.music_library.tiktok_commerce_cleared is
  'TikTok has_commerce_right for this sound. true = cleared for business use, so a post using it can be promoted; false = not cleared, Promote is turned off; null = not checked yet. Set from the TikTok song page (ScrapeCreators /v1/tiktok/song) or from our own posts. 2026-11-28.';
comment on column public.music_library.tiktok_commerce_checked_at is 'When tiktok_commerce_cleared was last read from TikTok.';
alter table public.music_trend_watch
  add column if not exists tiktok_commerce_cleared boolean;
comment on column public.music_trend_watch.tiktok_commerce_cleared is 'TikTok has_commerce_right for the sound, read during the weekly refresh. 2026-11-28.';
