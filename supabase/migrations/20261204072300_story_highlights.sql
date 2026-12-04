-- Story/Highlight (Character 6): everyday Instagram stories, each one posted by
-- hand and added to that account's highlights. Handover doc 2026-12-03/04;
-- Garreth's decisions 2026-12-04.
--
-- NOT A REGULAR CONTENT TYPE, on purpose:
--   * no content_type_registry row: the Smart Scheduler reads every registered
--     lane, would give a new one priority for a week, and counts it towards
--     the posting caps. Stories sit beside the posting plan, never inside it.
--   * not in post_deliveries: the health views (cache.v_account_view_health,
--     cache.v_account_last_post) count every hand-out there as a post sent,
--     and the calendar, Comment Generator, music picker and autolink read it
--     too. So a story is placed and ticked on its own row, here.
--
-- One row per library item. Each item is used once across the fleet, so the
-- placement (which account, which day) lives on the item itself. A Facebook
-- account that cross-posts its Instagram twin shows the twin's story on the
-- To-do; it is never given one of its own.
--
-- Rows are loaded from each batch's manifest.json by
-- scripts/story-highlights/import-manifest.mjs, and placed by the daily
-- planner (src/server/story-highlights.ts, /api/story-highlights/plan).

create table public.story_highlight_posts (
  content_id        text primary key,                 -- SH-<batch yyyymmdd>-<code>
  batch             text not null,                    -- the manifest's batch, e.g. 2026-12-03
  code              text not null,                    -- S01, S24f: review-round id
  media_type        text not null check (media_type in ('image', 'video')),
  category          text not null,
  her_in_photo      boolean not null default false,
  stage             text,
  scene             text,
  storage_path      text not null,
  media_url         text not null,
  width             integer,
  height            integer,
  duration_s        numeric,
  review_status     text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected')),
  watermark_cleaned boolean not null default false,
  scheduler_ready   boolean not null default false,
  -- Placement. 'unplaced' is stock. 'queued' is on an account's To-do for
  -- due_date. 'posted' is done (posted as a story and added to highlights).
  -- 'expired' was never ticked within the carry-over days: it is kept off
  -- the shelf, because it may have gone up unticked and an item must never
  -- appear on two accounts.
  account_id        bigint references public.accounts (id),
  due_date          date,
  placed_at         timestamptz,
  posting_status    text not null default 'unplaced'
                    check (posting_status in ('unplaced', 'queued', 'posted', 'expired')),
  posted_at         timestamptz,
  highlight_added   boolean not null default false,
  done_by           text,
  note              text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (batch, code),
  check ((posting_status = 'unplaced') = (account_id is null)),
  check ((account_id is null) = (due_date is null))
);

comment on table public.story_highlight_posts is
  'Story/Highlight library (Character 6). One row per item; each is used once. Never counts toward posting caps or cadence. Placed by the dashboard''s story planner, ticked on the To-do.';

-- At most one story a day per account.
create unique index story_highlight_posts_one_a_day
  on public.story_highlight_posts (account_id, due_date)
  where account_id is not null;

-- The planner's stock read.
create index story_highlight_posts_stock
  on public.story_highlight_posts (posting_status)
  where posting_status = 'unplaced';

-- Service role only, like post_deliveries.
alter table public.story_highlight_posts enable row level security;
revoke all on table public.story_highlight_posts from anon, authenticated;

-- Claude's read-only MCP connection sees new tables only after this.
select mcp.sync_grants();
