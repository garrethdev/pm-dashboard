-- Undo for supabase/migrations/20261203095310_authenticated_no_data.sql.
-- Gives the signed-in role (`authenticated`) back what it had before
-- 2026-12-03. Use only if something that signs in with a user login breaks.
-- Phase 3 (Claude's app sign-in) must be switched off before running this,
-- or the gap it closed is open again.

-- Not "grant all": several tables and functions were made service-role only
-- on purpose (devices, warmup_sessions, retire_phone_account(), ...). Before
-- the lockdown `authenticated` held exactly what anon holds (dry run
-- 2026-12-03: 2100 table rights, 106 sequences, 210 functions each, and anon
-- is unchanged since), so this copies anon's rights over, no more.
do $copy$
declare
  r record;
begin
  for r in
    select c.oid::regclass as rel, p.priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['select','insert','update','delete','truncate','references','trigger']) p(priv)
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f')
      and has_table_privilege('anon', c.oid, p.priv)
  loop
    execute format('grant %s on table %s to authenticated', r.priv, r.rel);
  end loop;
  for r in
    select c.oid::regclass as rel, p.priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join unnest(array['usage','select','update']) p(priv)
    where n.nspname = 'public' and c.relkind = 'S'
      and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, p.priv) else false end
  loop
    execute format('grant %s on sequence %s to authenticated', r.priv, r.rel);
  end loop;
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join aclexplode(p.proacl) a
    where n.nspname = 'public' and a.grantee = 'anon'::regrole and a.privilege_type = 'EXECUTE'
  loop
    execute format('grant execute on routine %s to authenticated', r.sig);
  end loop;
end
$copy$;

-- The SECURITY DEFINER functions the migration moved off PUBLIC.
do $undo$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname = any (array[
        'analytics_freshness_check', 'analytics_freshness_check_live', 'capture_post_view_snapshots',
        'cleora_notify_n8n', 'content_type_stats_fleet', 'enqueue_outlier_job',
        'finish_content_pipeline_job_v2', 'get_api_docs_state', 'outlier_alerts', 'outlier_claim',
        'outlier_complete_stage', 'outlier_decay', 'outlier_digest', 'outlier_due_accounts',
        'outlier_due_snapshots', 'outlier_evaluate', 'outlier_ingest', 'outlier_ingest_batch',
        'outlier_promote_on_analysis', 'outlier_queue_read', 'outlier_radar_batch',
        'outlier_record_snapshot', 'outlier_run_finish', 'outlier_run_start',
        'outlier_snapshot_batch', 'run_account_health_check', 'set_api_docs_state'])
  loop
    execute format('grant execute on routine %s to public', f.sig);
  end loop;
end
$undo$;

alter default privileges for role postgres in schema public grant all on tables to authenticated;
alter default privileges for role postgres in schema public grant all on sequences to authenticated;
alter default privileges for role postgres in schema public grant all on functions to authenticated;
