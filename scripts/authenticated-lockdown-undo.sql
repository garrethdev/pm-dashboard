-- Undo for supabase/migrations/20261203095310_authenticated_no_data.sql.
-- Gives the signed-in role (`authenticated`) back what it had before
-- 2026-12-03. Use only if something that signs in with a user login breaks.
-- Phase 3 (Claude's app sign-in) must be switched off before running this,
-- or the gap it closed is open again.

grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
grant execute on all routines in schema public to authenticated;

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
