-- MCP phase 3 prerequisite (2026-12-03): a signed-in Supabase login reaches no data.
--
-- Phase 3 lets Claude's apps sign in through Supabase's OAuth server. What
-- they get back is an ordinary Supabase login pass (role `authenticated`).
-- Until now that role held every right on every table in `public` (191 of
-- them without RLS), so the pass alone could write straight to the database
-- and skip the dashboard. Nothing we run uses that role for data: the
-- dashboard only asks Supabase "who is signed in", n8n and the renderer use the
-- anon or service key. Edge logs for 2026-12-02/03 show `authenticated` calls
-- to /auth only, none to /rest.
--
-- What this changes, for `authenticated` only:
--   * no rights on any table, view or sequence in `public`;
--   * no EXECUTE on any function in `public`. Functions are also run through
--     PUBLIC, so the SECURITY DEFINER ones (which skip table rights) are moved
--     from PUBLIC to explicit grants for anon and service_role: anon and the
--     service key keep exactly what they had. Ordinary (invoker) functions
--     stay runnable through PUBLIC but run with the caller's rights, which are
--     now none;
--   * new tables, sequences and functions that postgres creates in `public`
--     no longer grant it anything.
-- anon, service_role and storage are not touched. mcp_readonly (Claude's
-- read-only MCP role) loses the 25 SECURITY DEFINER functions it reached only
-- through PUBLIC; that is wanted, since they skip its column limits and most
-- of them write. Its table rights are unchanged (dry run 2026-12-03).
--
-- Check afterwards: `select * from public.authenticated_exposure_check();`
-- must return no rows. Run it again after adding a SECURITY DEFINER function
-- (new ones are runnable through PUBLIC by default; revoke that and grant anon,
-- service_role as below). Undo: scripts/authenticated-lockdown-undo.sql.

revoke all on all tables in schema public from authenticated;
revoke all on all sequences in schema public from authenticated;
revoke all on all routines in schema public from authenticated;

do $lock$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.prokind in ('f', 'p')
      and has_function_privilege('authenticated', p.oid, 'execute')
  loop
    -- grant first, so anon and the service key never lose it
    execute format('grant execute on routine %s to anon, service_role', f.sig);
    execute format('revoke execute on routine %s from public, authenticated', f.sig);
  end loop;
end
$lock$;

alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from authenticated;
alter default privileges for role postgres in schema public revoke all on functions from authenticated;

-- What `authenticated` can still reach in `public`. Empty means closed.
create or replace function public.authenticated_exposure_check()
returns table (kind text, name text)
language sql
stable
set search_path = ''
as $$
  select 'table'::text, c.oid::regclass::text
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_table_privilege('authenticated', c.oid, 'select, insert, update, delete, truncate, references, trigger')
         or has_any_column_privilege('authenticated', c.oid, 'select, insert, update, references'))
  union all
  select 'sequence', c.oid::regclass::text
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'S'
    -- has_sequence_privilege raises on a non-sequence, and the planner may
    -- test it before the filters above, so guard it
    and case when c.relkind = 'S' then has_sequence_privilege('authenticated', c.oid, 'usage, select, update') else false end
  union all
  select 'definer function', p.oid::regprocedure::text
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'execute')
  order by 1, 2;
$$;

-- grant before revoking (see the phase 2 notes: no superuser here)
grant execute on function public.authenticated_exposure_check() to service_role;
revoke execute on function public.authenticated_exposure_check() from public, anon, authenticated;
