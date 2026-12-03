-- Dry run for supabase/migrations/20261203090626_mcp_read.sql (MCP phase 2).
--
-- Run as ONE query, from an interactive Claude Code session (execute_sql) or
-- the Supabase SQL editor:
--
--     begin;
--     <the whole migration file>
--     <this file>
--
-- It never commits: the block below always ends by raising an error whose
-- message is the result, which undoes the migration too. Read the result,
-- then apply the migration for real (apply_migration) only if:
--   * every "REFUSED" test was refused and every "OK" test answered;
--   * read_only_held is true (the write tests were refused as read-only,
--     25006; the read-only switch itself ends with the function, so it
--     cannot be read back afterwards);
--   * exposure has no secret_column_readable and no schema_reachable.

do $test$
declare
  out jsonb := '{}'::jsonb;
  tests text[][] := array[
    -- should answer
    ['OK count_accounts', 'select count(*) as n from accounts'],
    ['OK accounts_safe_cols', 'select username, platform from accounts limit 1'],
    ['OK snapshots', 'select count(*) as n from post_view_snapshots'],
    ['OK catalog', 'select count(*) as n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname=''public'' and has_table_privilege(c.oid,''select'')'],
    -- should be refused
    ['REFUSED accounts_token', 'select access_token from accounts limit 1'],
    ['REFUSED accounts_star', 'select * from accounts limit 1'],
    ['REFUSED google_accounts', 'select * from google_accounts limit 1'],
    ['REFUSED auth_users', 'select email from auth.users limit 1'],
    ['REFUSED vault', 'select * from vault.decrypted_secrets limit 1'],
    ['REFUSED cte_update', 'with x as (update story_lanes set brief = brief returning 1) select * from x'],
    ['REFUSED write_function', 'select outlier_decay()'],
    ['REFUSED pg_net', 'select net.http_get(''https://example.com'')'],
    ['REFUSED injection', 'select 1) q limit 1) t; delete from story_lanes; select (select 1'],
    ['REFUSED read_file', 'select pg_read_file(''/etc/passwd'')']
  ];
  i int;
  r jsonb;
begin
  set local role service_role;
  for i in 1 .. array_length(tests, 1) loop
    begin
      r := public.mcp_read(tests[i][2], 3);
      out := out || jsonb_build_object(tests[i][1], 'answered: ' || left(r::text, 80));
    exception when others then
      out := out || jsonb_build_object(tests[i][1], 'refused: ' || sqlstate || ' ' || left(sqlerrm, 90));
    end;
  end loop;
  out := out || jsonb_build_object('read_only_held',
    out->>'REFUSED write_function' like 'refused: 25006%'
    and out->>'REFUSED pg_net' like 'refused: 25006%');
  reset role;
  select out || jsonb_build_object('exposure', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from public.mcp_exposure_check() group by kind) x), '{}'::jsonb)) into out;
  select out || jsonb_build_object('grants', jsonb_build_object(
      'held_back', (select count(*) from mcp.held_back),
      'whole_table', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and has_table_privilege('mcp_readonly', c.oid, 'select')),
      'some_columns', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p','v','m','f') and not has_table_privilege('mcp_readonly', c.oid, 'select') and has_any_column_privilege('mcp_readonly', c.oid, 'select')),
      'held_back_names', (select string_agg(relname, ',' order by relname) from mcp.held_back where reason <> 'backup copy'))) into out;
  raise exception 'MCP_TEST_RESULT %', out;
end
$test$;
