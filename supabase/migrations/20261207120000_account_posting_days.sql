-- Posting days for one account (Czedrick, 2026-12-07).
--
-- WHY. An account on watch or flagged gets its cadence cut by hand: "3 a week,
-- on Tuesday, Thursday and Saturday". The weekly number could already be set
-- per account, but not the days. The Smart Scheduler spread the week from the
-- front, so 3 a week came out as Monday, Tuesday, Wednesday and nothing after.
--
-- WHAT.
--   1. scheduler_overrides.post_days: the weekdays this account may post on,
--      0 = Sunday ... 6 = Saturday, New York days (the numbering work_week
--      uses). Read off the account-level row (bucket null), like
--      only_content_types. NULL = every working day, as before.
--   2. replace_scheduler_override() writes it.
--   3. v_scheduler_account_config(_all) pass it to the Smart Scheduler, which
--      plans nothing for the account on any other day and spreads the weekly
--      number over the chosen days only (scheduler 1.5.0, same day).
--   4. release_posts_off_days(): when posting days are saved, posts already
--      booked for this account on a day it no longer posts go back to the pool
--      (Czedrick: yes, return them). A post somebody has already acted on -
--      scheduled in the app, posted, failed or skipped - is left alone.
--
-- Character-level rows never carry post_days: the view reads it from the
-- account row only.

-- 1. The column ----------------------------------------------------------------
alter table public.scheduler_overrides
  add column if not exists post_days smallint[];

alter table public.scheduler_overrides
  drop constraint if exists scheduler_overrides_post_days_check;
alter table public.scheduler_overrides
  add constraint scheduler_overrides_post_days_check check (
    post_days is null
    or (cardinality(post_days) between 1 and 7 and post_days <@ '{0,1,2,3,4,5,6}'::smallint[])
  );

comment on column public.scheduler_overrides.post_days is
  'Weekdays this account may post on (0 = Sunday ... 6 = Saturday, New York days). '
  'Account-level row only. NULL = every working day. Set from the account''s '
  'Posting settings (Czedrick, 2026-12-07).';

-- 2. The atomic save -------------------------------------------------------------
-- Unchanged from 20260910143728_atomic_settings_writes.sql except post_days.
create or replace function public.replace_scheduler_override(
  p_scope text,
  p_scope_key text,
  p_rows jsonb
)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_inserted integer;
  v_foreign integer;
begin
  if p_scope is null or p_scope not in ('account', 'character') then
    raise exception 'replace_scheduler_override: unsupported scope %', p_scope;
  end if;
  if p_scope_key is null or btrim(p_scope_key) = '' then
    raise exception 'replace_scheduler_override: scope_key is required';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'replace_scheduler_override: p_rows must be a JSON array';
  end if;

  select count(*) into v_foreign
    from jsonb_to_recordset(p_rows) as r(scope text, scope_key text)
   where (r.scope is not null and r.scope is distinct from p_scope)
      or (r.scope_key is not null and r.scope_key is distinct from p_scope_key);
  if v_foreign > 0 then
    raise exception
      'replace_scheduler_override: % row(s) do not belong to %/%',
      v_foreign, p_scope, p_scope_key;
  end if;

  delete from public.scheduler_overrides
   where scope = p_scope and scope_key = p_scope_key;

  insert into public.scheduler_overrides (
    scope, scope_key, bucket, weekly_cap, daily_cap, max_posts_per_day,
    min_gap_minutes, spacing_minutes, window_start, window_end,
    active, note, bypass_guards, only_content_types, post_days
  )
  select
    p_scope, p_scope_key, r.bucket, r.weekly_cap, r.daily_cap, r.max_posts_per_day,
    r.min_gap_minutes, r.spacing_minutes, r.window_start, r.window_end,
    coalesce(r.active, true), r.note, coalesce(r.bypass_guards, false),
    r.only_content_types, r.post_days
  from jsonb_to_recordset(p_rows) as r(
    bucket text, weekly_cap integer, daily_cap integer, max_posts_per_day integer,
    min_gap_minutes integer, spacing_minutes integer,
    window_start time, window_end time,
    active boolean, note text, bypass_guards boolean, only_content_types text[],
    post_days smallint[]
  );

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.replace_scheduler_override(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_scheduler_override(text, text, jsonb) to service_role;

-- 3. The views --------------------------------------------------------------------
-- The live definition with post_days threaded through ov -> base -> ramped ->
-- resolved and appended as the LAST column (create or replace view can only
-- add columns at the end). Each replace is asserted, so a view that has
-- changed shape since this was written stops the migration instead of
-- half-applying.
do $mig$
declare
  v_def text := pg_get_viewdef('public.v_scheduler_account_config_all'::regclass, true);
  v_new text := v_def;
  v_step text;
  v_pairs text[][] := array[
    array['scheduler_overrides.only_content_types
           FROM scheduler_overrides',
          'scheduler_overrides.only_content_types,
            scheduler_overrides.post_days
           FROM scheduler_overrides'],
    array['COALESCE(oa_n.only_content_types, oc_n.only_content_types) AS only_content_types
           FROM acct x',
          'COALESCE(oa_n.only_content_types, oc_n.only_content_types) AS only_content_types,
            oa_n.post_days
           FROM acct x'],
    array['b.only_content_types,',
          'b.only_content_types,
            b.post_days,'],
    array['r.only_content_types,',
          'r.only_content_types,
            r.post_days,'],
    array['guard_cap AS guard_day_cap,
    only_content_types
   FROM resolved;',
          'guard_cap AS guard_day_cap,
    only_content_types,
    post_days
   FROM resolved;']
  ];
  i int;
begin
  for i in 1 .. array_length(v_pairs, 1) loop
    v_step := v_pairs[i][1];
    if position(v_step in v_new) = 0 then
      raise exception 'v_scheduler_account_config_all has changed shape (step %); edit this migration by hand', i;
    end if;
    v_new := replace(v_new, v_step, v_pairs[i][2]);
  end loop;
  execute 'create or replace view public.v_scheduler_account_config_all as ' || v_new;
end
$mig$;

create or replace view public.v_scheduler_account_config as
 SELECT c.geelark_profile,
    c."character",
    c.platform,
    c.account_created_on,
    c.age_days,
    c.health,
    c.glp_week_cap,
    c.fil_week_cap,
    c.max_posts_per_day,
    c.max_glp_per_day,
    c.max_filler_per_day,
    c.min_gap_minutes,
    c.spacing_minutes,
    c.window_start_min,
    c.window_end_min,
    c.deliv_attempts_7d,
    c.deliv_fails_7d,
    c.deliv_fail_rate_7d,
    c.can_deliver,
    c.throttle_reason,
    c.guard_day_cap,
    c.only_content_types,
    c.post_days
   FROM v_scheduler_account_config_all c
     JOIN accounts a ON a.geelark_profile = c.geelark_profile
  WHERE a.posting_paused IS FALSE;

-- 4. Return booked posts on the days the account no longer posts --------------------
-- Looks at every active content type's table for this account's rows that are
-- booked (posting_status 'Ready', not yet sent to a phone robot) from today
-- on, New York time, on a weekday outside p_post_days.
--   - If a person has already done something with it (a hand-out row for this
--     account that is not 'queued': scheduled in the app, posted, failed,
--     skipped), it is KEPT.
--   - Otherwise its queued hand-out rows are deleted (the Facebook copy first)
--     and the content row is cleared back to the pool, the same fields the
--     scheduler set: posting_status, profile, date, time, platform, task id.
-- Returns {"released": n, "kept": n}.
create or replace function public.release_posts_off_days(
  p_profile text,
  p_post_days smallint[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
set timezone = 'UTC'
as $$
declare
  v_acct     bigint;
  v_today    date := (now() at time zone 'America/New_York')::date;
  r          record;
  v_ids      text[];
  v_keep     text[];
  v_n        integer;
  v_released integer := 0;
  v_kept     integer := 0;
begin
  if p_post_days is null or cardinality(p_post_days) = 0 then
    return jsonb_build_object('released', 0, 'kept', 0);
  end if;
  if not (p_post_days <@ '{0,1,2,3,4,5,6}'::smallint[]) then
    raise exception 'release_posts_off_days: days must be 0 (Sunday) to 6 (Saturday)';
  end if;

  select id into v_acct from accounts where geelark_profile = p_profile;
  if v_acct is null then
    raise exception 'release_posts_off_days: no account %', p_profile;
  end if;

  for r in
    select distinct source_table, source_id_column, source_profile_column,
           source_date_column, source_time_column
      from content_type_registry
     where active
  loop
    execute format(
      'select coalesce(array_agg(t.%1$I::text), ''{}'')
         from public.%2$I t
        where t.%3$I = $1
          and t.posting_status = ''Ready''
          and t.geelark_task_id is null
          and t.%4$I is not null
          and left(t.%4$I::text, 10)::date >= $2
          and extract(dow from left(t.%4$I::text, 10)::date)::smallint <> all ($3)',
      r.source_id_column, r.source_table, r.source_profile_column, r.source_date_column)
      into v_ids
      using p_profile, v_today, p_post_days;

    continue when cardinality(v_ids) = 0;

    select coalesce(array_agg(distinct d.source_id), '{}') into v_keep
      from post_deliveries d
     where d.source_table = r.source_table
       and d.source_id = any (v_ids)
       and d.account_id = v_acct
       and d.mirror_of is null
       and d.status <> 'queued';
    v_kept := v_kept + cardinality(v_keep);
    v_ids := array(select unnest(v_ids) except select unnest(v_keep));
    continue when cardinality(v_ids) = 0;

    delete from post_deliveries m
     where m.status = 'queued'
       and m.mirror_of in (
         select d.id from post_deliveries d
          where d.source_table = r.source_table
            and d.source_id = any (v_ids)
            and d.account_id = v_acct);
    delete from post_deliveries d
     where d.source_table = r.source_table
       and d.source_id = any (v_ids)
       and d.account_id = v_acct
       and d.status = 'queued';

    execute format(
      'update public.%1$I
          set posting_status = null, %2$I = null, %3$I = null, %4$I = null,
              platform = null, geelark_task_id = null
        where %5$I::text = any ($1)
          and %2$I = $2
          and posting_status = ''Ready''',
      r.source_table, r.source_profile_column, r.source_date_column,
      r.source_time_column, r.source_id_column)
      using v_ids, p_profile;
    get diagnostics v_n = row_count;
    v_released := v_released + v_n;
  end loop;

  return jsonb_build_object('released', v_released, 'kept', v_kept);
end;
$$;

revoke all on function public.release_posts_off_days(text, smallint[]) from public, anon, authenticated;
grant execute on function public.release_posts_off_days(text, smallint[]) to service_role;

comment on function public.release_posts_off_days(text, smallint[]) is
  'Returns an account''s booked posts on weekdays outside p_post_days (today on, New York) '
  'to the pool. Leaves any post a person already acted on. Called when posting days are '
  'saved (Czedrick, 2026-12-07).';
