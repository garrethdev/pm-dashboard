-- Claude's read-only MCP connection, phase 2: the table path (Garreth asked
-- Czedrick to finish the MCP phases, 2026-12-03; plan of 2026-11-26).
--
-- Lets the dashboard's /api/mcp answer questions about any table, through ONE
-- function that runs Claude's SQL as a role that can only read:
--
--   * mcp_readonly    a role that cannot sign in and holds SELECT only. It is
--                     never granted a column whose name says secret (passwords,
--                     access tokens, 2FA seeds...), and backup copies and the
--                     login tables are held back whole.
--                     It skips row-level security (BYPASSRLS, approved by
--                     Garreth 2026-12-03): 115 of 307 tables have RLS on with
--                     no policy for it, so without this it saw 0 rows there
--                     (accounts read as empty). What it may see is decided by
--                     the column grants and held_back below, not by RLS.
--   * mcp.read()      runs the query AS mcp_readonly (it owns the function) and
--                     switches the transaction to read-only first, so even a
--                     function that writes behind the scenes is refused.
--   * mcp_read()      the public wrapper the dashboard calls. 8-second limit.
--                     Only service_role may call it.
--   * mcp.sync_grants()        re-run by hand after new tables are added.
--   * mcp_exposure_check()     lists any readable secret-looking column, any
--                              table nobody has decided on, any other schema
--                              the role can reach.
--
-- Changes no existing table. Undo: drop schema mcp cascade; drop function
-- public.mcp_read(text,int), public.mcp_exposure_check(); drop owned by
-- mcp_readonly; drop role mcp_readonly.

create role mcp_readonly nologin noinherit bypassrls;
-- Postgres 16+: the creator holds ADMIN on the role but may not act as it.
-- Acting as it is needed once, below, to hand it the reader function.
grant mcp_readonly to postgres with inherit false, set true;

create schema mcp;
revoke all on schema mcp from public;
grant usage on schema mcp to mcp_readonly, service_role;
grant usage on schema public to mcp_readonly;

-- ------------------------------------------------------------------ held back

create table mcp.held_back (
  relname text primary key,
  reason text not null
);
revoke all on mcp.held_back from public, anon, authenticated;
grant select on mcp.held_back to mcp_readonly;

insert into mcp.held_back (relname, reason) values
  ('google_accounts', 'Google passwords and 2FA seeds'),
  ('provision_queue', 'Gmail passwords and 2FA seeds'),
  ('captcha_service', '2FA seeds'),
  ('captcha_lookup', '2FA seeds'),
  ('carousel_connections', 'sign-in tokens of connected services');

-- Backup-style copies: old snapshots of live tables, some holding tokens.
insert into mcp.held_back (relname, reason)
select c.relname, 'backup copy'
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r', 'p')
  and c.relname ~ '(^_|backup|_bak|checkpoint)'
on conflict (relname) do nothing;

-- ------------------------------------------------------------------ grants

create function mcp.is_secret_column(col text) returns boolean
language sql immutable
as $$
  select col ~* '(passw|secret|totp|2fa|access_token|refresh_token|id_token|^tokens?$|api_?key|private_key|cookie|credential)'
$$;

-- Grant SELECT on every public table and view that is not held back. A table
-- with a secret-looking column gets a column-by-column grant without it, so a
-- secret column added later is never readable until someone decides.
create function mcp.sync_grants() returns table (relname text, granted text)
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  r record;
  safe text;
  n_secret int;
begin
  for r in
    select c.oid, c.relname as name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    order by c.relname
  loop
    execute format('revoke all on public.%I from mcp_readonly', r.name);
    if exists (select 1 from mcp.held_back h where h.relname = r.name) then
      relname := r.name; granted := 'held back'; return next;
      continue;
    end if;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) filter (where not mcp.is_secret_column(a.attname)),
           count(*) filter (where mcp.is_secret_column(a.attname))
      into safe, n_secret
    from pg_attribute a
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped;
    if n_secret = 0 then
      execute format('grant select on public.%I to mcp_readonly', r.name);
      relname := r.name; granted := 'all columns'; return next;
    elsif safe is not null then
      execute format('grant select (%s) on public.%I to mcp_readonly', safe, r.name);
      relname := r.name; granted := format('all but %s secret column(s)', n_secret); return next;
    else
      relname := r.name; granted := 'nothing (every column is secret)'; return next;
    end if;
  end loop;
end
$$;
revoke all on function mcp.sync_grants() from public, anon, authenticated, service_role;

select count(*) from mcp.sync_grants();

-- ------------------------------------------------------------------ the reader

-- Runs as its owner, mcp_readonly. The caller's SQL is wrapped as a subquery,
-- so it must be one SELECT; one extra row tells the caller there is more.
create function mcp.read(query text, max_rows int) returns jsonb
language plpgsql stable security definer
set search_path = public, pg_catalog
as $$
declare
  result jsonb;
begin
  -- Read-only while the query runs, whatever opened the transaction. Postgres
  -- undoes it when this function ends (it has a SET clause), so it cannot be
  -- read back afterwards; a write inside is refused with 25006.
  perform set_config('transaction_read_only', 'on', true);
  execute format(
    'select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (%s) q limit %s) t',
    query, greatest(1, least(coalesce(max_rows, 1000), 5000)) + 1
  ) into result;
  return result;
end
$$;
revoke all on function mcp.read(text, int) from public, anon, authenticated;
-- Grant before handing it over: postgres is not a superuser here, so once it
-- no longer owns the function it cannot grant on it (the grant survives the
-- change of owner).
grant execute on function mcp.read(text, int) to service_role;
grant create on schema mcp to mcp_readonly;
alter function mcp.read(text, int) owner to mcp_readonly;
revoke create on schema mcp from mcp_readonly;

-- What the dashboard calls. STABLE makes PostgREST open a read-only
-- transaction too; the timeout is applied to that transaction.
create function public.mcp_read(query text, max_rows int default 1000) returns jsonb
language sql stable
set statement_timeout = '8s'
as $$ select mcp.read(query, max_rows) $$;
revoke all on function public.mcp_read(text, int) from public, anon, authenticated;
grant execute on function public.mcp_read(text, int) to service_role;

-- ------------------------------------------------------------------ the check

create function public.mcp_exposure_check() returns table (kind text, relname text, detail text)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  -- A readable column whose name says secret.
  select 'secret_column_readable', c.relname::text, a.attname::text
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and a.attnum > 0 and not a.attisdropped
    and mcp.is_secret_column(a.attname)
    and has_column_privilege('mcp_readonly', c.oid, a.attnum, 'select')
  union all
  -- A table or view nobody has decided on: created since the last sync.
  select 'not_decided', c.relname::text, 'run: select * from mcp.sync_grants();'
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and not exists (select 1 from mcp.held_back h where h.relname = c.relname)
    and not has_any_column_privilege('mcp_readonly', c.oid, 'select')
  union all
  -- A schema the role can reach beyond its own two. `net` (pg_net, web
  -- calls) is a known exception: Supabase grants its USAGE to PUBLIC, so no
  -- role can be kept out of it. A call through it is still refused, because
  -- mcp.read runs the query read-only and pg_net must INSERT to send.
  select 'schema_reachable', s.nspname::text, 'usage'
  from pg_namespace s
  where has_schema_privilege('mcp_readonly', s.oid, 'usage')
    and s.nspname not in ('public', 'mcp', 'pg_catalog', 'information_schema', 'net')
    and s.nspname not like 'pg\_%'
$$;
revoke all on function public.mcp_exposure_check() from public, anon, authenticated;
grant execute on function public.mcp_exposure_check() to service_role;
