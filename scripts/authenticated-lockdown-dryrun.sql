-- Dry run for supabase/migrations/20261203095310_authenticated_no_data.sql.
--
-- Run as ONE query (execute_sql from an interactive session, or the SQL editor):
--
--     begin;
--     <PART A below>
--     <the whole migration file>
--     <PART B below>
--
-- It never commits: PART B ends by raising an error whose message is the
-- result, which undoes everything. Apply for real only if:
--   * exposure_after is 0 and every "authenticated ..." test was refused (42501);
--   * every "anon ..." / "service_role ..." test matches before (anon has never
--     had UPDATE on story_lanes, so "anon write story_lanes" is refused both times);
--   * anon_same and service_role_same are true (they keep exactly what they had).
-- No function is called for real: some of them call n8n over the network,
-- which a rollback cannot undo.

-- ===== PART A: snapshot before =====
create temp table _lock_before on commit drop as
select r.role,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     cross join unnest(array['select','insert','update','delete','truncate','references','trigger']) p(priv)
     where n.nspname = 'public' and c.relkind in ('r','p','v','m','f')
       and has_table_privilege(r.role, c.oid, p.priv)) as table_rights,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S' and case when c.relkind = 'S' then has_sequence_privilege(r.role, c.oid, 'usage') else false end) as sequences,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege(r.role, p.oid, 'execute')) as routines
from (values ('anon'), ('service_role'), ('authenticated'), ('mcp_readonly')) r(role);

-- ===== PART B: tests after (paste after the migration) =====
do $test$
declare
  out jsonb := '{}'::jsonb;
  tests text[][] := array[
    ['authenticated', 'authenticated read accounts',   'select count(*) from public.accounts'],
    ['authenticated', 'authenticated read snapshots',  'select count(*) from public.post_view_snapshots'],
    ['authenticated', 'authenticated write story_lanes','update public.story_lanes set brief = brief where false'],
    ['authenticated', 'authenticated insert accounts', 'insert into public.accounts (username) select null where false'],
    ['anon',          'anon read accounts',            'select count(*) from public.accounts'],
    ['anon',          'anon write story_lanes',        'update public.story_lanes set brief = brief where false'],
    ['service_role',  'service_role read accounts',    'select count(*) from public.accounts'],
    ['service_role',  'service_role write story_lanes','update public.story_lanes set brief = brief where false']
  ];
  i int;
  now_counts jsonb;
begin
  for i in 1 .. array_length(tests, 1) loop
    begin
      execute format('set local role %I', tests[i][1]);
      execute tests[i][3];
      out := out || jsonb_build_object(tests[i][2], 'answered');
    exception when others then
      out := out || jsonb_build_object(tests[i][2], 'refused: ' || sqlstate || ' ' || left(sqlerrm, 80));
    end;
    reset role;
  end loop;

  -- definer functions: checked by right, never called
  out := out || jsonb_build_object(
    'authenticated can run outlier_ingest', (select bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'outlier_ingest'),
    'anon can run outlier_ingest',          (select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'outlier_ingest'),
    'anon can run cleora_notify_n8n',       (select bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'cleora_notify_n8n'));

  select jsonb_object_agg(r.role, jsonb_build_object(
      'table_rights', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         cross join unnest(array['select','insert','update','delete','truncate','references','trigger']) p(priv)
         where n.nspname = 'public' and c.relkind in ('r','p','v','m','f')
           and has_table_privilege(r.role, c.oid, p.priv)),
      'sequences', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'S' and case when c.relkind = 'S' then has_sequence_privilege(r.role, c.oid, 'usage') else false end),
      'routines', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege(r.role, p.oid, 'execute'))))
    into now_counts
  from (values ('anon'), ('service_role'), ('authenticated'), ('mcp_readonly')) r(role);

  out := out || jsonb_build_object(
    'before', (select jsonb_object_agg(role, jsonb_build_object('table_rights', table_rights, 'sequences', sequences, 'routines', routines)) from _lock_before),
    'after', now_counts,
    -- anon and service_role may only gain (explicit grants replace PUBLIC); +1 routine is the new check
    'anon_same', (select now_counts->'anon'->>'table_rights' = b.table_rights::text
                     and now_counts->'anon'->>'sequences' = b.sequences::text
                     and (now_counts->'anon'->>'routines')::int = b.routines from _lock_before b where b.role = 'anon'),
    'service_role_same', (select now_counts->'service_role'->>'table_rights' = b.table_rights::text
                     and now_counts->'service_role'->>'sequences' = b.sequences::text
                     and (now_counts->'service_role'->>'routines')::int = b.routines + 1 from _lock_before b where b.role = 'service_role'),
    'exposure_after', (select count(*) from public.authenticated_exposure_check()),
    'exposure_names', (select string_agg(kind || ' ' || name, ', ') from (select * from public.authenticated_exposure_check() limit 20) x));

  raise exception 'LOCKDOWN_TEST_RESULT %', out;
end
$test$;
