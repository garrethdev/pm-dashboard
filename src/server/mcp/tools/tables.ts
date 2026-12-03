import { z } from "zod";
import { mcpRead } from "@/lib/data/mcp-read";
import { exportKeyFor } from "@/server/mcp/auth";
import { defineTool } from "@/server/mcp/registry";
import { decodeCursor, encodeCursor, failure, reply } from "@/server/mcp/shape";
import {
  EXPORT_TTL_MS,
  OPS,
  checkQuery,
  countQuery,
  literal,
  pagedQuery,
  rowsQuery,
  signExport,
  type Filter,
} from "@/server/mcp/sql";
import { stamp } from "@/server/mcp/tools/common";

/**
 * The table path (MCP phase 2, 2026-12-03): any table or view, for the
 * questions no dashboard page answers. Everything goes through `mcpRead`,
 * which runs as a database role that can only read and was never granted a
 * secret column. Login tables and backup copies are held back whole.
 */

const ROWS_MAX = 200;
const SQL_MAX = 1000;

const tableInput = z.string().describe("Table or view name in the public schema, e.g. story_bank. pm_catalog lists them.");

interface Column {
  name: string;
  type: string;
  nullable: boolean;
  readable: boolean;
  primary_key: boolean;
  about: string | null;
}

export async function describeTable(table: string): Promise<{ columns: Column[]; kind: string | null; rowsEstimate: number | null; about: string | null }> {
  const t = literal(table);
  const [cols, rel] = await Promise.all([
    mcpRead<Column>(
      `select a.attname::text as name, format_type(a.atttypid, a.atttypmod) as type, not a.attnotnull as nullable,
              has_column_privilege(c.oid, a.attnum, 'select') as readable,
              coalesce(a.attnum = any(i.indkey::int2[]), false) as primary_key,
              col_description(c.oid, a.attnum) as about
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
         left join pg_index i on i.indrelid = c.oid and i.indisprimary
        where n.nspname = 'public' and c.relname = ${t}
        order by a.attnum`,
      2000,
    ),
    mcpRead<{ kind: string; rows_estimate: number | null; about: string | null }>(
      `select case c.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'f' then 'foreign table' else 'table' end as kind,
              case when c.reltuples < 0 then null else c.reltuples::bigint end as rows_estimate,
              obj_description(c.oid, 'pg_class') as about
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = ${t}`,
      1,
    ),
  ]);
  return { columns: cols.rows, kind: rel.rows[0]?.kind ?? null, rowsEstimate: rel.rows[0]?.rows_estimate ?? null, about: rel.rows[0]?.about ?? null };
}

/** Why a table cannot be read, or null when it can. */
export async function unreadable(table: string, columns: Column[]): Promise<string | null> {
  if (columns.length === 0) return `There is no table or view called ${table} in the public schema. pm_catalog lists them.`;
  if (columns.some((c) => c.readable)) return null;
  const held = await mcpRead<{ reason: string }>(`select reason from mcp.held_back where relname = ${literal(table)}`, 1);
  return held.rows[0]
    ? `${table} is held back from Claude: ${held.rows[0].reason}.`
    : `${table} is new and nobody has decided whether Claude may read it yet (run mcp.sync_grants() in the database).`;
}

export const pmCatalog = defineTool({
  name: "pm_catalog",
  title: "Tables",
  description:
    "Every table and view in the database that Claude may read, with its kind, an estimated row count and its description. The answer also names what is held back (logins, 2FA seeds, backup copies). Use this to find where data lives when no other pm_ tool covers it, then pm_describe for its columns.",
  pages: [],
  input: {
    q: z.string().optional().describe("Only names containing these letters, e.g. story or tiktok."),
  },
  run: async (args) => {
    const like = args.q ? ` and c.relname ilike ${literal(`%${args.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`)}` : "";
    const [tables, held] = await Promise.all([
      mcpRead<Record<string, unknown>>(
        `select c.relname::text as name,
                case c.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'f' then 'foreign table' else 'table' end as kind,
                case when c.reltuples < 0 then null else c.reltuples::bigint end as rows_estimate,
                case when has_table_privilege(c.oid, 'select') then 'all' else 'some (secret columns left out)' end as columns,
                left(obj_description(c.oid, 'pg_class'), 160) as about
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
            and has_any_column_privilege(c.oid, 'select')${like}
          order by c.relname`,
        5000,
      ),
      mcpRead<{ relname: string; reason: string }>(`select relname, reason from mcp.held_back order by relname`, 5000),
    ]);
    const backups = held.rows.filter((h) => h.reason === "backup copy").length;
    return reply(
      {
        tables: tables.rows,
        heldBack: held.rows.filter((h) => h.reason !== "backup copy"),
        heldBackBackupCopies: backups,
      },
      { tool: "pm_catalog", view: "list", ...stamp(), total: tables.rows.length, returned: tables.rows.length, note: "rows_estimate is the database's own estimate, refreshed when it analyses a table." },
    );
  },
});

export const pmDescribe = defineTool({
  name: "pm_describe",
  title: "One table's columns",
  description:
    "One table or view: its columns with their types, whether Claude may read each (secret columns may not be read), the primary key, descriptions, an estimated row count and three sample rows.",
  pages: [],
  input: { table: tableInput },
  run: async (args) => {
    const d = await describeTable(args.table);
    const why = await unreadable(args.table, d.columns);
    if (why) return failure("pm_describe", why);
    const readable = d.columns.filter((c) => c.readable).map((c) => c.name);
    const sample = await mcpRead(rowsQuery({ table: args.table, columns: readable }), 3);
    return reply(
      { table: args.table, kind: d.kind, about: d.about, rowsEstimate: d.rowsEstimate, columns: d.columns, sample: sample.rows },
      { tool: "pm_describe", view: "table", ...stamp() },
    );
  },
});

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const pmRows = defineTool({
  name: "pm_rows",
  title: "Rows from a table",
  description: `Rows from one table or view, with filters, a sort, chosen columns and paging (at most ${ROWS_MAX} rows a page). meta.total is the exact number of rows matching the filters. Columns default to every column Claude may read. Filters are joined with AND; for anything more (joins, grouping, OR) use pm_sql.`,
  pages: [],
  input: {
    table: tableInput,
    columns: z.array(z.string()).optional().describe("Columns to return. Default: every readable column."),
    where: z
      .array(
        z.object({
          column: z.string(),
          op: z.enum(OPS).describe("eq, neq, gt, gte, lt, lte, like, ilike (use % as the wildcard), in (value is a list), is_null, not_null."),
          value: z.union([scalar, z.array(scalar)]).optional(),
        }),
      )
      .optional()
      .describe("Filters, all of which must match."),
    orderBy: z.array(z.string()).optional().describe("Columns to sort by. Default: the primary key."),
    desc: z.boolean().optional().describe("Sort newest/largest first."),
    count: z.boolean().optional().describe("Count the matching rows (default true). Turn off on very large tables if it is slow."),
    limit: z.number().int().min(1).max(ROWS_MAX).optional().describe(`Rows per page. Default 50, most ${ROWS_MAX}.`),
    cursor: z.string().optional().describe("meta.nextCursor from the previous reply, to get the next page."),
  },
  run: async (args) => {
    const d = await describeTable(args.table);
    const why = await unreadable(args.table, d.columns);
    if (why) return failure("pm_rows", why);
    const readable = new Set(d.columns.filter((c) => c.readable).map((c) => c.name));
    const known = new Set(d.columns.map((c) => c.name));
    const named = [...(args.columns ?? []), ...(args.where ?? []).map((w) => w.column), ...(args.orderBy ?? [])];
    const missing = named.filter((c) => !known.has(c));
    if (missing.length) return failure("pm_rows", `${args.table} has no column ${missing.join(", ")}. pm_describe lists its columns.`);
    const secret = named.filter((c) => !readable.has(c));
    if (secret.length) return failure("pm_rows", `Claude may not read ${secret.join(", ")} on ${args.table}: secret columns are left out.`);

    const columns = args.columns?.length ? args.columns : [...readable];
    const orderBy = args.orderBy?.length ? args.orderBy : d.columns.filter((c) => c.primary_key && c.readable).map((c) => c.name);
    const filters = (args.where ?? []) as Filter[];
    const limit = Math.min(args.limit ?? 50, ROWS_MAX);
    const offset = decodeCursor(args.cursor);

    const [page, counted] = await Promise.all([
      mcpRead(rowsQuery({ table: args.table, columns, filters, orderBy, desc: args.desc, offset }), limit),
      args.count === false ? Promise.resolve(null) : mcpRead<{ n: number }>(countQuery(args.table, filters), 1).catch(() => null),
    ]);
    return reply(page.rows, {
      tool: "pm_rows",
      view: args.table,
      ...stamp(),
      total: counted?.rows[0] ? Number(counted.rows[0].n) : undefined,
      returned: page.rows.length,
      nextCursor: page.more ? encodeCursor(offset + page.rows.length) : null,
      note: orderBy.length ? undefined : "No sort and no primary key: pages may overlap. Pass orderBy for stable paging.",
    });
  },
});

export const pmSql = defineTool({
  name: "pm_sql",
  title: "Read-only SQL",
  description: `One read-only SQL query (SELECT or WITH) over the public schema, for counts, joins and grouping. It runs as a role that can only read, inside a read-only transaction, for at most 8 seconds. Secret columns cannot be read, so name your columns on tables that have them (accounts: SELECT * is refused). Up to ${SQL_MAX} rows a page; meta.nextCursor pages on. Add ORDER BY when you page.`,
  pages: [],
  input: {
    query: z.string().describe("One SELECT or WITH statement. No trailing statements."),
    limit: z.number().int().min(1).max(SQL_MAX).optional().describe(`Rows per page. Default 100, most ${SQL_MAX}.`),
    cursor: z.string().optional().describe("meta.nextCursor from the previous reply, to get the next page."),
  },
  run: async (args) => {
    const checked = checkQuery(args.query);
    if (!checked.ok) return failure("pm_sql", checked.error);
    const limit = Math.min(args.limit ?? 100, SQL_MAX);
    const offset = decodeCursor(args.cursor);
    const page = await mcpRead(pagedQuery(checked.sql, offset), limit);
    return reply(page.rows, {
      tool: "pm_sql",
      view: "query",
      ...stamp(),
      returned: page.rows.length,
      nextCursor: page.more ? encodeCursor(offset + page.rows.length) : null,
    });
  },
});

/** Where the dashboard answers, for the link. MCP_PUBLIC_URL, else Vercel's production address. */
function siteUrl(): string {
  const explicit = process.env.MCP_PUBLIC_URL?.replace(/\/$/, "");
  if (explicit) return explicit;
  const prod = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return prod ? `https://${prod}` : "http://localhost:3000";
}

export const pmExport = defineTool({
  name: "pm_export",
  title: "Export a file",
  description:
    "A download link for a whole table or a query's result, as CSV or JSON Lines. The file comes straight from the database and never passes through the chat, so it suits pulls too big for pm_rows. The link works for 10 minutes and only while your MCP token does. Emails, phone numbers and proxy addresses are masked in the file, as in replies. Give a query an ORDER BY so the file comes out in a stable order.",
  pages: [],
  input: {
    table: z.string().optional().describe("A whole table or view. Give this or query."),
    query: z.string().optional().describe("One SELECT or WITH statement. Give this or table."),
    format: z.enum(["csv", "jsonl"]).optional().describe("csv (default) or jsonl."),
  },
  run: async (args, caller) => {
    if (Boolean(args.table) === Boolean(args.query)) return failure("pm_export", "Give either table or query, not both.");
    let target: string;
    if (args.table) {
      const d = await describeTable(args.table);
      const why = await unreadable(args.table, d.columns);
      if (why) return failure("pm_export", why);
      target = args.table;
    } else {
      const checked = checkQuery(args.query ?? "");
      if (!checked.ok) return failure("pm_export", checked.error);
      if (checked.sql.length > 4000) return failure("pm_export", "The query is too long for a link (4,000 characters at most).");
      target = checked.sql;
    }
    const key = exportKeyFor(caller.email);
    if (!key) return failure("pm_export", "Export links need a personal MCP token; this caller has none.");
    const format = args.format ?? "csv";
    const expires = Date.now() + EXPORT_TTL_MS;
    const token = signExport({ e: caller.email, k: args.table ? "table" : "query", v: target, f: format, x: expires }, key);
    return reply(
      { url: `${siteUrl()}/api/mcp/export?t=${token}`, format, expiresAt: new Date(expires).toISOString() },
      { tool: "pm_export", view: args.table ? "table" : "query", ...stamp(), note: "Open the link in a browser, or fetch it with curl -o. It expires in 10 minutes." },
    );
  },
});
