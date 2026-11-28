-- Story Wall renditions (Garreth, 2026-11-28): a re-cut of an existing Story Wall video with a slight tweak,
-- saved so it is clearly different from the usual Story Wall. The first one shows a before and after photo of
-- Character 6 for a brief flash. A rendition keeps the story of the video it comes from and gets the content_id
-- of that video plus a two-digit number (SW-037.01 is the first rendition of SW-037).
alter table public.story_wall_posts
  add column if not exists rendition text,
  add column if not exists rendition_of text references public.story_wall_posts(content_id);
comment on column public.story_wall_posts.rendition is 'null for a usual Story Wall video; otherwise what the rendition changes, e.g. before_after_flash.';
comment on column public.story_wall_posts.rendition_of is 'content_id of the Story Wall video this rendition was made from.';