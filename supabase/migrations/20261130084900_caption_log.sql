-- caption_log: one row for every caption the Character 6 Caption Maker (n8n SSw8zmGThQNAmng1) saves,
-- so posts with the new captions (rules v4 onward) can be told apart in experiments (Garreth, 2026-11-30).
-- Join to posts: row_ref = carousel_id / content_id (post_performance.carousel_id, unified_posts.content_id).
create table if not exists public.caption_log (
  id             bigserial primary key,
  created_at     timestamptz not null default now(),
  content_type   text not null,          -- content_type_registry key, e.g. story_wall_video
  source_table   text not null,
  row_key        text not null,          -- the filter the maker saved with, e.g. id=eq.123
  row_ref        text,                   -- carousel_id or content_id when the row had one
  caption        text not null,          -- exactly what was saved
  clean_caption  text,                   -- before the typing quirks
  rules_version  text not null,          -- e.g. v4.1
  ending         text,                   -- open / verdict / none
  length_band    text,                   -- short / medium / long
  names_group    boolean,
  has_emoji      boolean,
  story_id       bigint,                 -- story_bank id the caption was written from, if any
  run_id         text                    -- n8n execution id
);
create index if not exists caption_log_ref_idx on public.caption_log (content_type, row_ref);
create index if not exists caption_log_key_idx on public.caption_log (source_table, row_key);
alter table public.caption_log enable row level security;
revoke all on public.caption_log from anon, authenticated;
revoke all on sequence public.caption_log_id_seq from anon, authenticated;
