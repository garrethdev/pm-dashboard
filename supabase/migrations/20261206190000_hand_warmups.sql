-- Hand warm-up list (Garreth, 2026-12-06): a few minutes of real activity a
-- day, done by hand by Yurie, on the Instagram and Facebook accounts that the
-- shared health verdict (v_account_health_v3, the same row the dashboard and
-- the n8n View-Collapse Detector read) or an automatic hold has flagged.
--
-- Not a warmup session and not a post, on purpose:
--   * not warmup_sessions: those are the two daily scroll sessions, and the
--     robot keeps doing them. This list is the social part on top.
--   * not post_deliveries: the health views count every row there as a post.
--
-- One run per account at a time, over several working days ("Day 2 of 5").
-- Each day of a run is a handful of tasks, each naming the creator it is
-- about where it has one. TikTok is out of scope (Garreth, 2026-12-06).
--
-- Rows are written by the daily planner (src/server/hand-warmups.ts,
-- /api/hand-warmups/plan) and ticked from the To-do page.

create table public.hand_warmup_runs (
  id             bigint generated always as identity primary key,
  account_id     bigint not null references public.accounts (id),
  -- Why the run started: views_dropped (collapsing or shadowbanned), watch,
  -- auto_hold (an open account_auto_holds row) or warmup_overdue.
  reason         text not null check (reason in ('views_dropped', 'watch', 'auto_hold', 'warmup_overdue')),
  -- The verdict and numbers that started it, for the record.
  evidence       jsonb,
  started_on     date not null,
  days_planned   smallint not null check (days_planned between 1 and 10),
  -- The day of the run the latest tasks belong to (1 = the first day).
  current_day    smallint not null default 0,
  -- Planner checks in a row that read healthy. Two end a run early.
  healthy_checks smallint not null default 0,
  -- The New York day the planner last read its verdict, so a second run on
  -- the same day does not count the same healthy reading twice.
  checked_on     date,
  ended_at       timestamptz,
  -- recovered: healthy twice in a row. finished: all days done.
  -- no_recovery: all days done and still flagged (goes to the bell).
  -- stopped: the account can no longer be worked (paused, banned, off its phone).
  outcome        text check (outcome in ('recovered', 'finished', 'no_recovery', 'stopped')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check ((ended_at is null) = (outcome is null))
);

-- One open run per account.
create unique index hand_warmup_runs_one_open on public.hand_warmup_runs (account_id) where ended_at is null;

create table public.hand_warmup_tasks (
  id             bigint generated always as identity primary key,
  run_id         bigint not null references public.hand_warmup_runs (id) on delete cascade,
  account_id     bigint not null references public.accounts (id),
  day_no         smallint not null,
  position       smallint not null,
  due_date       date not null,
  -- follow, comment, reply_own, react_story, save, share_story, repost, like_more
  action         text not null,
  creator_id     bigint references public.follow_creators (id),
  -- Copied at planning time, so the card still reads right if the creator is retired.
  creator_handle text,
  status         text not null default 'todo' check (status in ('todo', 'done', 'skipped', 'expired')),
  done_at        timestamptz,
  done_by        text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (run_id, day_no, position)
);

create index hand_warmup_tasks_account_due on public.hand_warmup_tasks (account_id, due_date);
create index hand_warmup_tasks_open on public.hand_warmup_tasks (status) where status = 'todo';

alter table public.hand_warmup_runs enable row level security;
alter table public.hand_warmup_tasks enable row level security;
revoke all on public.hand_warmup_runs from anon, authenticated;
revoke all on public.hand_warmup_tasks from anon, authenticated;

-- Facebook pages may now be on the follow list (Facebook accounts get named
-- pages to follow and comment on, like Instagram accounts get creators).
alter table public.follow_creators drop constraint follow_creators_platform_check;
alter table public.follow_creators
  add constraint follow_creators_platform_check check (platform in ('tiktok', 'instagram', 'facebook'));
