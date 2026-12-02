-- Handler picks inbox. Garreth, 2026-12-02 (same build as handler_picks).
--
-- The n8n robot "Trends: Handler picks" can reach Handler but holds no key for
-- the dashboard, so the two meet here:
--   1. Fridays 11:00 UTC, the dashboard reads the weekly X post and drops the
--      TikTok accounts it names here as `handle` rows
--      (/api/carousel-generator/trends/handler-picks/robot/weekly-post).
--   2. Daily 07:30 New York, n8n asks Handler for its winners and looks up any
--      pending `handle` rows, dropping what it finds here as `post` rows
--      (Handler's post JSON as given) and marking the handles done.
--   3. Daily 13:15 UTC, the dashboard saves the pending `post` rows as picks
--      with their "fits us" score (/api/carousel-generator/trends/handler-picks/robot/run).

create table public.handler_pick_inbox (
  id               bigserial primary key,
  kind             text not null check (kind in ('handle', 'post')),
  handle           text,                 -- kind = handle: the TikTok account named in the weekly post
  post             jsonb,                -- kind = post: the post exactly as Handler returned it
  found_via        text not null default 'winners' check (found_via in ('winners', 'weekly_post')),
  weekly_post_url  text,
  status           text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  note             text,
  created_at       timestamptz not null default now(),
  processed_at     timestamptz,
  check ((kind = 'handle' and handle is not null) or (kind = 'post' and post is not null))
);

create index handler_pick_inbox_pending_idx on public.handler_pick_inbox (kind, status, id);
create unique index handler_pick_inbox_handle_once on public.handler_pick_inbox (handle, weekly_post_url) where kind = 'handle';

comment on table public.handler_pick_inbox is
  'Hand-over between the n8n robot "Trends: Handler picks" and the dashboard (2026-12-02): handles to look up in Handler, and Handler posts to save as picks.';

alter table public.handler_pick_inbox enable row level security;
revoke all on table public.handler_pick_inbox from anon, authenticated;
revoke all on sequence public.handler_pick_inbox_id_seq from anon, authenticated;
