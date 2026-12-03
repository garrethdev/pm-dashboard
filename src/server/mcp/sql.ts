import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The table path's SQL helpers (MCP phase 2, 2026-12-03). Pure functions, no
 * imports from the data layer: tested in sql.test.ts.
 *
 * The database is what keeps this read-only: every query runs through
 * `mcp_read`, as a role that holds SELECT only, in a read-only transaction.
 * These checks only turn a bad request into a clear answer before it costs a
 * round trip, and keep a query to the one statement `mcp_read` expects.
 */

export const SQL_MAX_LENGTH = 8_000;

/** Remove comments and the insides of quoted strings and names, so `;` and keywords can be found. */
function blankQuoted(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += " ";
      continue;
    }
    if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end < 0 ? sql.length : end + 2;
      out += " ";
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === c && sql[j + 1] === c) j += 2;
        else if (sql[j] === c) break;
        else j++;
      }
      out += c + c;
      i = j + 1;
      continue;
    }
    if (c === "$") {
      const tag = sql.slice(i).match(/^\$[A-Za-z_]*\$/);
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        i = end < 0 ? sql.length : end + tag[0].length;
        out += "''";
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

export type Checked = { ok: true; sql: string } | { ok: false; error: string };

/**
 * One read-only statement: starts with SELECT, WITH, VALUES or TABLE, has no
 * second statement, and fits in SQL_MAX_LENGTH. A trailing `;` is dropped.
 */
export function checkQuery(raw: string): Checked {
  const sql = (raw ?? "").trim().replace(/;\s*$/, "").trim();
  if (!sql) return { ok: false, error: "The query is empty." };
  if (sql.length > SQL_MAX_LENGTH) return { ok: false, error: `The query is longer than ${SQL_MAX_LENGTH} characters.` };
  const bare = blankQuoted(sql);
  if (bare.includes(";")) return { ok: false, error: "One statement at a time: remove the `;` inside the query." };
  const first = bare.trim().match(/^\(*\s*([A-Za-z]+)/)?.[1]?.toLowerCase();
  if (!first || !["select", "with", "values", "table"].includes(first)) {
    return { ok: false, error: "Only reading is possible here: the query must start with SELECT or WITH." };
  }
  // The wrapper puts the query inside `(...)`, so a stray `)` could close it early.
  let depth = 0;
  for (const ch of bare) {
    if (ch === "(") depth++;
    if (ch === ")" && --depth < 0) return { ok: false, error: "The query has a `)` with no matching `(`." };
  }
  if (depth !== 0) return { ok: false, error: "The query has a `(` with no matching `)`." };
  return { ok: true, sql };
}

/** A table or column name, double-quoted. Plain names only: letters, digits, `_`. */
export function ident(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(name ?? "")) throw new Error(`"${name}" is not a table or column name.`);
  return `"${name}"`;
}

export type Scalar = string | number | boolean | null;

/** A value as an SQL literal. Strings are quoted with '' doubled (standard_conforming_strings is on). */
export function literal(v: Scalar): string {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error("Numbers must be finite.");
    return String(v);
  }
  return `'${String(v).replace(/'/g, "''")}'`;
}

export const OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "in", "is_null", "not_null"] as const;
export type Op = (typeof OPS)[number];

export interface Filter {
  column: string;
  op: Op;
  value?: Scalar | Scalar[];
}

const SYMBOL: Record<string, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=", like: "like", ilike: "ilike" };

export function whereClause(filters: Filter[] | undefined): string {
  if (!filters || filters.length === 0) return "";
  const parts = filters.map((f) => {
    const col = ident(f.column);
    if (f.op === "is_null") return `${col} is null`;
    if (f.op === "not_null") return `${col} is not null`;
    if (f.op === "in") {
      const list = Array.isArray(f.value) ? f.value : [f.value ?? null];
      if (list.length === 0) throw new Error(`"in" on ${f.column} needs at least one value.`);
      return `${col} in (${list.map(literal).join(", ")})`;
    }
    if (Array.isArray(f.value)) throw new Error(`Only "in" takes a list (${f.column}).`);
    if (f.value === undefined) throw new Error(`${f.op} on ${f.column} needs a value.`);
    // Compared as text when a string is given, so a date or uuid column takes '2026-12-01'.
    return `${col} ${SYMBOL[f.op]} ${literal(f.value)}`;
  });
  return ` where ${parts.join(" and ")}`;
}

export interface RowsRequest {
  table: string;
  columns: string[];
  filters?: Filter[];
  orderBy?: string[];
  desc?: boolean;
  offset?: number;
}

/** `select <columns> from public.<table> where … order by … offset N`. The page size is mcp_read's max_rows. */
export function rowsQuery(r: RowsRequest): string {
  if (r.columns.length === 0) throw new Error("No columns to read.");
  const cols = r.columns.map(ident).join(", ");
  const order = r.orderBy && r.orderBy.length ? ` order by ${r.orderBy.map((c) => `${ident(c)}${r.desc ? " desc" : ""}`).join(", ")}` : "";
  const offset = r.offset && r.offset > 0 ? ` offset ${Math.trunc(r.offset)}` : "";
  return `select ${cols} from public.${ident(r.table)}${whereClause(r.filters)}${order}${offset}`;
}

export function countQuery(table: string, filters?: Filter[]): string {
  return `select count(*)::bigint as n from public.${ident(table)}${whereClause(filters)}`;
}

/** A checked query, paged: `select * from (<query>) s offset N`. */
export function pagedQuery(sql: string, offset: number): string {
  return offset > 0 ? `select * from (${sql}) s offset ${Math.trunc(offset)}` : sql;
}

// ---------------------------------------------------------------- export links

export const EXPORT_TTL_MS = 10 * 60_000;

export interface ExportGrant {
  /** Who asked. The link works only while their token does. */
  e: string;
  /** A whole table, or a query. */
  k: "table" | "query";
  v: string;
  f: "csv" | "jsonl";
  /** Expiry, ms since epoch. */
  x: number;
}

function mac(body: string, key: Buffer): string {
  return createHmac("sha256", key).update(`mcp-export:${body}`).digest("base64url");
}

/** `<payload>.<signature>`, signed with the asker's own token hash. */
export function signExport(grant: ExportGrant, key: Buffer): string {
  const body = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return `${body}.${mac(body, key)}`;
}

/** The grant inside a link, unverified: only to find whose key checks it. */
export function peekExport(token: string): ExportGrant | null {
  const [body] = (token ?? "").split(".");
  try {
    const g = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ExportGrant;
    if (typeof g?.e !== "string" || (g.k !== "table" && g.k !== "query") || typeof g.v !== "string" || (g.f !== "csv" && g.f !== "jsonl") || typeof g.x !== "number") {
      return null;
    }
    return g;
  } catch {
    return null;
  }
}

export function verifyExport(token: string, key: Buffer, now = Date.now()): { ok: true; grant: ExportGrant } | { ok: false; error: string } {
  const [body, sig] = (token ?? "").split(".");
  const grant = peekExport(token);
  if (!body || !sig || !grant) return { ok: false, error: "This export link is not valid." };
  const want = Buffer.from(mac(body, key));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, error: "This export link is not valid." };
  if (grant.x < now) return { ok: false, error: "This export link has expired. Ask Claude for a new one." };
  return { ok: true, grant };
}

// ---------------------------------------------------------------- files

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(values: unknown[]): string {
  return values.map(csvCell).join(",") + "\n";
}
