import { NextResponse } from "next/server";
import { mcpRead } from "@/lib/data/mcp-read";
import { exportKeyFor } from "@/server/mcp/auth";
import { scrub } from "@/server/mcp/shape";
import { csvLine, pagedQuery, peekExport, rowsQuery, verifyExport } from "@/server/mcp/sql";
import { describeTable, unreadable } from "@/server/mcp/tools/tables";

/**
 * GET /api/mcp/export?t=<signed> — the file behind a pm_export link (MCP
 * phase 2, 2026-12-03).
 *
 * The link is the credential: signed with the asker's own MCP token hash, good
 * for 10 minutes, and dead as soon as their token or their place in
 * ALLOWED_EMAILS goes. Rows come from the database 5,000 at a time through
 * `mcp_read` (the read-only role) and are streamed straight out, so a large
 * table never sits in memory or passes through the chat. Each row is scrubbed
 * and masked exactly like an MCP reply.
 *
 * Let past the sign-in cookie check in `proxy.ts`, like /api/mcp.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PAGE = 5_000;
/** One export at a time on a server instance, so a big pull cannot crowd out the pages. */
let busy = false;

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const peek = peekExport(token);
  const key = peek ? exportKeyFor(peek.e) : null;
  const checked = key ? verifyExport(token, key) : { ok: false as const, error: "This export link is not valid." };
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 403 });
  const grant = checked.grant;

  // What to read: a table's readable columns in primary-key order, or the query.
  let pageQuery: (offset: number) => string;
  let name: string;
  if (grant.k === "table") {
    const d = await describeTable(grant.v);
    const why = await unreadable(grant.v, d.columns);
    if (why) return NextResponse.json({ error: why }, { status: 404 });
    const columns = d.columns.filter((c) => c.readable).map((c) => c.name);
    const orderBy = d.columns.filter((c) => c.primary_key && c.readable).map((c) => c.name);
    pageQuery = (offset) => rowsQuery({ table: grant.v, columns, orderBy: orderBy.length ? orderBy : columns.slice(0, 1), offset });
    name = grant.v;
  } else {
    pageQuery = (offset) => pagedQuery(grant.v, offset);
    name = "query";
  }

  if (busy) return NextResponse.json({ error: "Another export is running. Try again in a minute." }, { status: 429 });
  busy = true;

  const encoder = new TextEncoder();
  let offset = 0;
  let header: string[] | null = null;
  let rows = 0;
  const started = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const page = await mcpRead<Record<string, unknown>>(pageQuery(offset), PAGE);
        let chunk = "";
        for (const raw of page.rows) {
          const row = scrub(raw) as Record<string, unknown>;
          if (grant.f === "jsonl") {
            chunk += JSON.stringify(row) + "\n";
          } else {
            if (!header) {
              header = Object.keys(row);
              chunk += csvLine(header);
            }
            chunk += csvLine(header.map((h) => row[h]));
          }
        }
        rows += page.rows.length;
        offset += page.rows.length;
        if (chunk) controller.enqueue(encoder.encode(chunk));
        if (!page.more) {
          console.log(JSON.stringify({ mcp: "export", email: grant.e, kind: grant.k, name, format: grant.f, rows, ms: Date.now() - started }));
          busy = false;
          controller.close();
        }
      } catch (err) {
        busy = false;
        console.log(JSON.stringify({ mcp: "export", email: grant.e, kind: grant.k, name, rows, error: err instanceof Error ? err.message : String(err) }));
        // Headers are gone by now; the last line of the file says what happened.
        const msg = `\nEXPORT STOPPED after ${rows} rows: ${err instanceof Error ? err.message : "read failed"}\n`;
        controller.enqueue(encoder.encode(msg));
        controller.close();
      }
    },
    cancel() {
      busy = false;
    },
  });

  const stampName = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new Response(stream, {
    headers: {
      "Content-Type": grant.f === "jsonl" ? "application/x-ndjson; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${stampName}.${grant.f === "jsonl" ? "jsonl" : "csv"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
