import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Keeps the signed-in role locked out (MCP phase 3, 2026-12-03).
 *
 * Migration 20261203095310_authenticated_no_data took every database right
 * away from `authenticated`, the role a Claude-app sign-in gets. Postgres still
 * lets EVERYONE run a new function unless told otherwise, and a SECURITY
 * DEFINER function skips the table rights that were taken away. So any later
 * migration that creates one in `public` must, in the same file, revoke it
 * from public (then grant it to anon and/or service_role as needed).
 * `select * from public.authenticated_exposure_check();` is the live check.
 */

const DIR = join(process.cwd(), "supabase/migrations");
const LOCKDOWN = "20261203095310";

/** SECURITY DEFINER functions in `public` that the SQL creates but never revokes from public. */
export function unlockedDefiners(sql: string): string[] {
  const text = sql.replace(/--[^\n]*/g, "");
  const create = /create\s+(?:or\s+replace\s+)?function\s+(?:"?public"?\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi;
  const starts = [...text.matchAll(create)].filter((m) => {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 1), m.index);
    const qualified = text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length);
    // unqualified, or public.: other schemas (mcp, private, ...) are not reachable through PostgREST
    return before !== "." && (/function\s+"?public"?\./i.test(qualified) || !/function\s+"?[a-z_]+"?\.\s*/i.test(qualified));
  });
  const out: string[] = [];
  starts.forEach((m, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : text.length;
    const body = text.slice(m.index, end);
    if (!/security\s+definer/i.test(body)) return;
    const name = m[1].toLowerCase();
    const revoke = new RegExp(
      // The name may sit anywhere in a comma list after "on function(s)", as Postgres allows.
      `revoke\\s+(?:all|execute)[^;]*?on\\s+(?:function|routine)s?\\s+(?:[^;]*?,\\s*)?(?:"?public"?\\.)?"?${name}"?\\b[^;]*?from\\s+[^;]*\\bpublic\\b(?!\\.)`,
      "i",
    );
    if (!revoke.test(text)) out.push(name);
  });
  return out;
}

describe("SECURITY DEFINER functions stay locked", () => {
  it("every migration after the lockdown revokes its new definer functions from public", () => {
    const late = readdirSync(DIR).filter((f) => /^\d{14}_.*\.sql$/.test(f) && f.slice(0, 14) > LOCKDOWN);
    const problems = late.flatMap((f) => unlockedDefiners(readFileSync(join(DIR, f), "utf8")).map((n) => `${f}: ${n}`));
    expect(problems).toEqual([]);
  });

  it("spots an unlocked one and accepts a locked one", () => {
    const open = "create or replace function public.do_it() returns void language sql security definer as $$ select 1 $$;";
    expect(unlockedDefiners(open)).toEqual(["do_it"]);
    expect(unlockedDefiners(`${open}\nrevoke execute on function public.do_it() from public, authenticated;`)).toEqual([]);
    expect(unlockedDefiners(`${open}\nrevoke all on function do_it() from anon, public;`)).toEqual([]);
    // one revoke may list several functions
    expect(unlockedDefiners(`${open}\nrevoke all on function public.other(int), public.do_it() from public, anon;`)).toEqual([]);
    expect(unlockedDefiners(`${open}\nrevoke all on function public.other(int) from public;\ngrant execute on function public.do_it() to service_role;`)).toEqual(["do_it"]);
    // revoking from a role named like the schema is not enough
    expect(unlockedDefiners(`${open}\nrevoke execute on function public.do_it() from anon;`)).toEqual(["do_it"]);
    // invoker functions and other schemas are not its business
    expect(unlockedDefiners("create function public.plain() returns int language sql as $$ select 1 $$;")).toEqual([]);
    expect(unlockedDefiners("create function mcp.read() returns int language sql security definer as $$ select 1 $$;")).toEqual([]);
  });
});
