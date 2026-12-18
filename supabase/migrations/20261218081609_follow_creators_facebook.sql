-- Creators to follow: Facebook creators allowed (Garreth, 2026-12-18).
--
-- WHY. Hand warm-ups on Facebook accounts hand out "follow this creator"
-- tasks from follow_creators (platform = 'facebook'), but the list only held
-- TikTok and Instagram, so Facebook warm-ups could only reply to their own
-- comments. The list now takes Facebook creators too; the first ones were
-- found 2026-12-18 by Facebook video search and checked by hand.
--
-- handle is the page's username (facebook.com/<handle>), or its numeric id
-- for pages that have no username; both open the profile.
--
-- The monthly refresh does not check Facebook rows: it reads TikTok and
-- Instagram only, so Facebook creators are never retired by it.
alter table public.follow_creators
  drop constraint if exists follow_creators_platform_check;
alter table public.follow_creators
  add constraint follow_creators_platform_check
  check (platform in ('tiktok', 'instagram', 'facebook'));
