/**
 * The one door from the MCP table tools into the database (MCP phase 2,
 * 2026-12-03): `public.mcp_read(query, max_rows)`.
 *
 * That function runs the query as `mcp_readonly`, a role that holds SELECT
 * only and was never granted a secret column, inside a read-only transaction
 * with an 8-second limit (supabase/migrations/20261203090626_mcp_read.sql).
 * This file calls nothing else, so it cannot be used to reach a function that
 * writes; that is why the MCP fence allows it while it blocks `sbRpc`.
 */

export class McpReadError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "McpReadError";
  }
}

/**
 * Up to `maxRows` rows of a SELECT, and whether there are more. The database
 * returns one row past the page to say so. `maxRows` is held to 1..5000.
 */
export async function mcpRead<T = Record<string, unknown>>(query: string, maxRows: number): Promise<{ rows: T[]; more: boolean }> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const size = Math.min(Math.max(Math.trunc(maxRows) || 1, 1), 5000);
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/mcp_read`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, max_rows: size }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    // PostgREST passes the database's own words on: "permission denied for
    // table …", "canceling statement due to statement timeout". Claude needs them.
    let message = `The database refused the query (HTTP ${res.status}).`;
    let code: string | null = null;
    try {
      const body = (await res.json()) as { message?: string; code?: string; hint?: string };
      if (body.code === "PGRST202") {
        message = "The table path is not set up yet: the mcp_read function is missing from the database.";
      } else if (body.message) {
        message = body.hint ? `${body.message} (${body.hint})` : body.message;
      }
      code = body.code ?? null;
    } catch {
      /* not JSON: keep the plain message */
    }
    throw new McpReadError(message, code);
  }
  const all = ((await res.json()) ?? []) as T[];
  return { rows: all.slice(0, size), more: all.length > size };
}
