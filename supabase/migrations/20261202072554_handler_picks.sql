-- Handler picks in Trends. Garreth, 2026-12-02.
--
-- The Story Wall format (our 258k-view post SW-031) came from Handler
-- (gethandler.ai). Handler's research library holds the TikTok outliers its
-- founder posts each week on X ("slideshow meta … go dupe them"). A daily n8n
-- robot ("Trends: Handler picks") takes Handler's top winners in simple
-- formats, plus the accounts named in the weekly post, and leaves them in
-- handler_pick_inbox (next migration); the dashboard's daily run writes them here.
--
-- One row per TikTok post. Each pick points at its reference in
-- references_unified (a new row tagged `handler_pick`, or the existing row if
-- the library already had that post). The "fits us" check only orders and
-- labels picks; nothing is hidden because it does not fit (Garreth: a post
-- that does not fit may be tweaked to fit).

create table public.handler_picks (
  id                bigserial primary key,
  reference_id      bigint not null references public.references_unified(id) on delete cascade,
  tiktok_id         text not null unique,
  handler_post_id   text,                  -- Handler's own id for the post
  handler_url       text,                  -- the post in Handler's app
  source_url        text not null,         -- the TikTok post
  handle            text,
  format            text not null,         -- Handler's format: slideshow, silent_ugc, text_heavy, talking_head, animation, other
  media_type        text not null,         -- slideshow or video
  slide_count       integer,
  duration_sec      integer,
  outlier           numeric,               -- how many times its account's usual views (Handler's "55×")
  pull_stars        integer,               -- Handler's 1–5 "pull"
  industry          text,
  niche             text,
  handler_note      text,                  -- Handler's one-line read of the format
  thumbnail_url     text,
  views             bigint,
  likes             bigint,
  saves             bigint,
  comments          bigint,
  found_via         text not null default 'winners' check (found_via in ('winners', 'weekly_post')),
  weekly_post_url   text,                  -- the X post that named it, when found_via = 'weekly_post'
  fit_score         integer not null,      -- 0–100, see src/server/trends/handler-fit.ts
  fit_label         text not null check (fit_label in ('fits', 'could', 'not_yet')),
  fit_reasons       text[] not null default '{}',
  first_picked_at   timestamptz not null default now(),
  last_picked_at    timestamptz not null default now()
);

create index handler_picks_fit_idx on public.handler_picks (fit_score desc, id);
create index handler_picks_fresh_idx on public.handler_picks (last_picked_at desc);
create index handler_picks_reference_idx on public.handler_picks (reference_id);

comment on table public.handler_picks is
  'Handler picks for Trends (2026-12-02): TikTok outliers from Handler''s library and its founder''s weekly X post, with a "fits us" score that orders and labels, never hides.';

alter table public.handler_picks enable row level security;
revoke all on table public.handler_picks from anon, authenticated;
revoke all on sequence public.handler_picks_id_seq from anon, authenticated;
