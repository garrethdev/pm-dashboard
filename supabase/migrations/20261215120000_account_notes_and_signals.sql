-- Yurie's notes and the collapse detector in one place, so they can steer the
-- hand warm-ups (Garreth, 2026-12-15).
--
-- Why: the report button saved observations, but nothing read them, and the
-- one observation so far (13 Dec) named its accounts in the text where no
-- system could connect them. The detector's verdict is worked out fresh every
-- time, so "did the account recover after these actions?" could not be asked.
-- And a skipped hand warm-up task kept no reason.
--
-- What this adds:
--   1. issues.tags: optional ticks on a report, from a fixed list, so notes
--      can be counted and acted on. The free text stays.
--   2. hand_warmup_tasks.skip_reason / skip_note: why a task could not be done.
--   3. account_health_daily: one saved copy of each active account's verdict a
--      day, taken by pg_cron at 06:30 UTC (01:30 ET), before the hand warm-up
--      planner runs at 06:40.
--   4. v_account_signals: one feed per account of everything that says how it
--      is doing: the detector's verdict when it changed, notes and reports,
--      hand warm-up tasks done or skipped, runs that ended, automatic holds
--      and Garreth's health reviews.
--
-- Everything here is server-only, like the tables it reads.

-- 1. Tags on reports -----------------------------------------------------------

alter table public.issues
  add column if not exists tags text[] not null default '{}';

alter table public.issues
  add constraint issues_tags_check check (
    tags <@ array['action_blocked', 'story_missing', 'music_unavailable', 'comments_hidden',
                  'follower_drop', 'login_check', 'looks_normal']::text[]
  );

comment on column public.issues.tags is
  'Optional ticks from a fixed list (src/lib/data/report-rules.ts REPORT_TAGS): action_blocked, story_missing, music_unavailable, comments_hidden, follower_drop, login_check, looks_normal. The hand warm-up planner reads action_blocked and story_missing.';

create or replace view public.v_reports with (security_invoker = true) as
select
  i.id,
  i.kind,
  i.reported_at,
  i.reported_by,
  i.category,
  i.description,
  i.status,
  i.status_changed_at,
  i.page_path,
  i.screenshot_path,
  coalesce(
    jsonb_agg(
      jsonb_build_object(
        'profile', a.geelark_profile,
        'username', a.username,
        'display_name', a.display_name,
        'platform', a.platform,
        'post_id', a.post_id,
        'post_url', a.post_url,
        'posted_at', a.posted_at
      )
      order by a.id
    ) filter (where a.id is not null),
    '[]'::jsonb
  ) as accounts,
  i.tags
from public.issues i
left join public.issue_accounts a on a.issue_id = i.id
group by i.id;

revoke all on public.v_reports from public, anon, authenticated;
grant select on public.v_reports to service_role;

-- 2. Why a hand warm-up task was skipped -------------------------------------

alter table public.hand_warmup_tasks
  add column if not exists skip_reason text,
  add column if not exists skip_note text;

alter table public.hand_warmup_tasks
  add constraint hand_warmup_tasks_skip_reason_check check (
    skip_reason is null
    or skip_reason in ('no_story', 'post_gone', 'no_comments', 'action_blocked', 'option_missing', 'other')
  ),
  add constraint hand_warmup_tasks_skip_only_when_skipped check (
    status = 'skipped' or (skip_reason is null and skip_note is null)
  ),
  add constraint hand_warmup_tasks_skip_note_len check (skip_note is null or length(skip_note) <= 500);

comment on column public.hand_warmup_tasks.skip_reason is
  'Why a skipped task could not be done (src/lib/data/hand-warmup-rules.ts SKIP_REASONS). Null on older skips and on tasks not skipped.';

-- 3. A daily copy of each account's verdict ----------------------------------

create table if not exists public.account_health_daily (
  day             date not null,
  account_id      bigint not null references public.accounts (id) on delete cascade,
  geelark_profile text,
  platform        text,
  health          text not null,
  base_health     text,
  health_reason   text,
  median_7d       double precision,
  median_28d      double precision,
  posts_7d        integer,
  posting_paused  boolean,
  captured_at     timestamptz not null default now(),
  primary key (day, account_id)
);

create index if not exists account_health_daily_account on public.account_health_daily (account_id, day);

alter table public.account_health_daily enable row level security;
revoke all on public.account_health_daily from public, anon, authenticated;
grant select, insert, update, delete on public.account_health_daily to service_role;

comment on table public.account_health_daily is
  'One copy a day (New York date) of each active account''s verdict from v_account_health_v3, taken at 06:30 UTC by pg_cron (capture_account_health_daily). The view itself is always "now"; this is its history.';

create or replace function public.capture_account_health_daily()
returns integer
language sql
security definer
set search_path = public
as $$
  with saved as (
    insert into public.account_health_daily as d (
      day, account_id, geelark_profile, platform, health, base_health, health_reason,
      median_7d, median_28d, posts_7d, posting_paused, captured_at
    )
    select
      (now() at time zone 'America/New_York')::date,
      h.id, h.geelark_profile, h.platform, h.health, h.base_health, h.health_reason,
      h.median_7d, h.median_28d, h.posts_7d::integer, h.posting_paused, now()
    from public.v_account_health_v3 h
    where h.is_active and h.health is not null
    on conflict (day, account_id) do update set
      geelark_profile = excluded.geelark_profile,
      platform        = excluded.platform,
      health          = excluded.health,
      base_health     = excluded.base_health,
      health_reason   = excluded.health_reason,
      median_7d       = excluded.median_7d,
      median_28d      = excluded.median_28d,
      posts_7d        = excluded.posts_7d,
      posting_paused  = excluded.posting_paused,
      captured_at     = excluded.captured_at
    returning 1
  )
  select count(*)::integer from saved;
$$;

revoke all on function public.capture_account_health_daily() from public, anon, authenticated;
grant execute on function public.capture_account_health_daily() to service_role;

select cron.schedule(
  'capture-account-health-daily',
  '30 6 * * *',
  $$select public.capture_account_health_daily()$$
);

-- Today's copy now, so the history starts today rather than tomorrow.
select public.capture_account_health_daily();

-- 4. One feed per account ----------------------------------------------------

create or replace view public.v_account_signals with (security_invoker = true) as
with verdicts as (
  select
    d.account_id,
    d.captured_at,
    d.health,
    d.health_reason,
    lag(d.health) over (partition by d.account_id order by d.day) as prev_health
  from public.account_health_daily d
)
-- the detector, only on the days its verdict changed (and the first copy)
select
  v.account_id,
  v.captured_at as at,
  'detector'::text as source,
  'verdict'::text as kind,
  v.health as label,
  v.health_reason as detail,
  null::text[] as tags,
  null::text as post_id,
  null::text as by_email,
  null::bigint as ref_id
from verdicts v
where v.prev_health is distinct from v.health

union all
-- notes and reports that name the account
select
  a.account_id,
  i.reported_at,
  'person',
  i.kind,
  i.category,
  i.description,
  i.tags,
  a.post_id,
  i.reported_by,
  i.id
from public.issues i
join public.issue_accounts a on a.issue_id = i.id
where a.account_id is not null

union all
-- hand warm-up tasks done or skipped
select
  t.account_id,
  t.done_at,
  'hand_warmup',
  case when t.status = 'skipped' then 'task_skipped' else 'task_done' end,
  t.action,
  nullif(concat_ws(' · ', t.creator_handle, t.skip_note), ''),
  case when t.skip_reason is not null then array[t.skip_reason] end,
  null,
  t.done_by,
  t.id
from public.hand_warmup_tasks t
where t.status in ('done', 'skipped') and t.done_at is not null

union all
-- hand warm-up runs that ended
select
  r.account_id,
  r.ended_at,
  'hand_warmup',
  'run_ended',
  r.outcome,
  r.reason,
  null,
  null,
  null,
  r.id
from public.hand_warmup_runs r
where r.ended_at is not null

union all
-- automatic holds, started and ended
select h.account_id, h.started_at, 'auto_hold', 'hold_started', h.rule, null, null, null, null, h.id
from public.account_auto_holds h
union all
select h.account_id, h.ended_at, 'auto_hold', 'hold_ended', h.outcome, h.rule, null, null, null, h.id
from public.account_auto_holds h
where h.ended_at is not null

union all
-- Garreth's health reviews (stored by Profile, not by account id)
select
  acc.id,
  rv.reviewed_at,
  'review',
  'health_review',
  rv.human_verdict,
  nullif(concat_ws(' · ', 'system said ' || rv.system_verdict, rv.note), ''),
  null,
  null,
  rv.reviewed_by,
  rv.id
from public.account_health_reviews rv
join public.accounts acc on acc.geelark_profile = rv.geelark_profile;

revoke all on public.v_account_signals from public, anon, authenticated;
grant select on public.v_account_signals to service_role;

comment on view public.v_account_signals is
  'Everything that says how one account is doing, newest last by "at": the detector''s verdict on the days it changed (account_health_daily), notes and reports naming it (issues + issue_accounts, with tags), hand warm-up tasks done or skipped (with skip_reason in tags) and runs ended, automatic holds started and ended, and health reviews. Read with account_id=eq.<id>&order=at.desc.';
