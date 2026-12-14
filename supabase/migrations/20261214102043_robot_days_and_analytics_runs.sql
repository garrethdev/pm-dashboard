-- What the warmup robot tells the dashboard besides warmups (Garreth, 2026-12-14).
--
-- WHY. The Friday analytics job has never read a post since it was built
-- (post_screen_readings last 2026-11-11), and every question about it ("is the
-- Friday analytics time set on the Air?", "did a phone even start the slot?",
-- "what did it say when it stopped?") waited on Yurie zipping log files off the
-- MacBook Air. The robot (garrethdev/warmup-runner, 2026-12-14 patch) now sends
-- two more things, so we can look ourselves:
--
--   robot_days     the day's plan, each time the robot makes one (every start
--                  and 00:05): its version, how many warmups, which phones,
--                  the Friday analytics setting as it stands in the Air's
--                  config/fleet.json, and today's analytics slots.
--   analytics_runs one phone's Friday analytics slot once over (read, skipped
--                  or crashed), each account's counts, and the slot's own log
--                  lines, like a warmup's diary.
--
-- Both are written only through POST /api/warmup-runner/robot-days and
-- /analytics-runs. A repeat (a retry after a timeout) lands once.
--
-- KEEPING. Both are kept; the analytics log is cleared after 30 days, as a
-- warmup report's diary is, by the dashboard whenever a new run arrives.
create table if not exists public.robot_days (
  id                 bigint generated always as identity primary key,
  -- The New York day the plan is for.
  day                date        not null,
  planned_at         timestamptz not null,
  -- The robot's installed version (its package's label), or "unknown".
  robot_version      text        not null,
  warmups            integer     not null,
  -- The phone ids the plan used, as text: ["25","26","28"].
  phones             jsonb       not null default '[]'::jsonb,
  -- The Friday analytics setting in the Air's config/fleet.json, as it is:
  -- {day, window, warmupWindow, timezone, accounts}. NULL when the setter has
  -- never been run, which means no Friday analytics at all.
  analytics_setting  jsonb,
  -- Today's analytics slots, one per phone: [] on any other day.
  -- [{deviceId, startsAt, windowEnd, takesWindow}]
  analytics_slots    jsonb       not null default '[]'::jsonb,
  created_at         timestamptz not null default now(),

  constraint robot_days_warmups_check check (warmups >= 0),
  constraint robot_days_version_check check (char_length(robot_version) between 1 and 100),
  constraint robot_days_phones_check check (jsonb_typeof(phones) = 'array'),
  constraint robot_days_slots_check check (jsonb_typeof(analytics_slots) = 'array'),
  constraint robot_days_setting_check
    check (analytics_setting is null or jsonb_typeof(analytics_setting) = 'object'),
  constraint robot_days_one_per_plan unique (day, planned_at)
);

comment on table public.robot_days is
  'The warmup robot''s plan for the day, one row each time it makes one (each start and 00:05), Garreth 2026-12-14. Written only through POST /api/warmup-runner/robot-days. analytics_setting NULL = the Friday analytics time was never set on the Air.';

create index if not exists idx_robot_days_planned
  on public.robot_days (planned_at desc);

create table if not exists public.analytics_runs (
  id             bigint generated always as identity primary key,
  -- The New York day of the slot.
  day            date        not null,
  -- The phone, kept on the row like warmup_reports.
  device_id      bigint      not null references public.devices (id) on delete restrict,
  -- The planned New York time, "HH:MM".
  planned        text        not null,
  -- When the slot began on the phone; NULL when it was skipped before that.
  started_at     timestamptz,
  ended_at       timestamptz not null,
  outcome        text        not null,
  -- Why it was skipped, or what went wrong. NULL when it finished.
  note           text,
  -- One entry per account read: {accountId, handle, platform, startedAt,
  -- endedAt, outcome, note, ended, posts, read, skipped, problems,
  -- screenshots, uploaded, viewers}.
  accounts       jsonb       not null default '[]'::jsonb,
  robot_version  text        not null,
  -- The robot's own JSON log lines for this slot, newline-separated, keys
  -- scrubbed on the Air. Cleared after 30 days.
  log            text,
  has_log        boolean     generated always as (log is not null) stored,
  cleared_at     timestamptz,
  created_at     timestamptz not null default now(),

  constraint analytics_runs_outcome_check
    check (outcome in ('finished', 'skipped', 'crashed')),
  constraint analytics_runs_planned_check
    check (planned ~ '^[0-2][0-9]:[0-5][0-9]$'),
  constraint analytics_runs_ended_after_started_check
    check (started_at is null or ended_at >= started_at),
  constraint analytics_runs_accounts_check
    check (jsonb_typeof(accounts) = 'array'),
  constraint analytics_runs_version_check
    check (char_length(robot_version) between 1 and 100),
  constraint analytics_runs_log_size_check
    check (log is null or char_length(log) <= 1000000),
  constraint analytics_runs_one_per_slot
    unique (day, device_id, planned)
);

comment on table public.analytics_runs is
  'One row per phone per Friday analytics slot, once over (finished, skipped or crashed), with each account''s counts and the slot''s log (Garreth, 2026-12-14). Written only through POST /api/warmup-runner/analytics-runs. log cleared after 30 days.';
comment on column public.analytics_runs.log is
  'The robot''s own JSON log lines (pino) for this slot, newline-separated, keys scrubbed. Up to 1,000,000 characters. Cleared after 30 days.';

create index if not exists idx_analytics_runs_ended
  on public.analytics_runs (ended_at desc);

-- Service role only, as warmup_reports is. The revoke names anon and
-- authenticated, because Supabase's default privileges grant both by name.
alter table public.robot_days enable row level security;
revoke all on table public.robot_days from anon, authenticated;
alter table public.analytics_runs enable row level security;
revoke all on table public.analytics_runs from anon, authenticated;

-- Claude's read-only MCP connection reads new tables only after this.
select mcp.sync_grants();
