-- The 7-day warmup plan for new Instagram accounts (Garreth's ticket, 2026-12-16;
-- Czedrick's go-ahead the same day: build it, and go live on day 8 only after
-- at least 10 finished warmups).
--
-- WHY. We add about one Instagram account a week, so the fleet barely grows
-- (1 Instagram ban on the phones ever, 2026-12-16). The age ramp (nothing until day 9, then 1 a day,
-- 2 a day from day 16, full from day 23) ties an account up for about three
-- weeks. The plan warms an account for 7 days, then it goes live on day 8 at
-- 1 post a day for a week, 2 a day the next week, then its normal cadence.
--
-- WHAT. One row per account on the plan. An account with no row is not on the
-- plan and nothing about it changes: the age ramp still applies to it.
--
--   started_on    the plan's day 1 (a New York date). Go-live is due on
--                 started_on + 7 (day 8), once 10 warmups are finished.
--   went_live_on  the New York date somebody pressed "Go live" (posting
--                 unpaused). NULL = still warming. The scheduler counts the
--                 1/day and 2/day weeks from this date
--                 (v_scheduler_account_config_all, next migration but one).
--
-- When the plan's own health check (auto-hold rule plan_views) sees views
-- collapse in the first 21 days after going live, it pauses posting and
-- starts the plan again: went_live_on back to NULL, started_on = that day.
create table if not exists public.warmup_plans (
  id            bigint generated always as identity primary key,
  account_id    bigint      not null unique references public.accounts (id) on delete cascade,
  plan          text        not null default '7_day'
    check (plan in ('7_day')),
  started_on    date        not null,
  went_live_on  date,
  created_at    timestamptz not null default now(),
  created_by    text,
  updated_at    timestamptz not null default now(),
  constraint warmup_plans_live_after_start
    check (went_live_on is null or went_live_on >= started_on)
);

comment on table public.warmup_plans is
  'Accounts on the 7-day warmup plan (Garreth, 2026-12-16). No row = not on the plan, age ramp as before. '
  'started_on = day 1; go-live due started_on + 7 with at least 10 finished warmups; '
  'went_live_on = when posting was unpaused, the scheduler''s 1/day then 2/day weeks count from it.';

-- Service role only, as account_auto_holds is. The revoke names anon and
-- authenticated, because Supabase's default privileges grant both by name.
alter table public.warmup_plans enable row level security;
revoke all on table public.warmup_plans from anon, authenticated;
grant select, insert, update, delete on table public.warmup_plans to service_role;

-- Claude's read-only connection sees the new table too.
select mcp.sync_grants();
