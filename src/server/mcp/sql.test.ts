import { describe, expect, it } from "vitest";
import {
  EXPORT_TTL_MS,
  checkQuery,
  countQuery,
  csvLine,
  ident,
  literal,
  pagedQuery,
  peekExport,
  rowsQuery,
  signExport,
  verifyExport,
  whereClause,
} from "@/server/mcp/sql";

describe("checkQuery", () => {
  it("accepts one SELECT or WITH, dropping a trailing semicolon", () => {
    expect(checkQuery("select 1;")).toEqual({ ok: true, sql: "select 1" });
    expect(checkQuery("  WITH x as (select 1) select * from x  ")).toEqual({ ok: true, sql: "WITH x as (select 1) select * from x" });
    expect(checkQuery("(select 1)").ok).toBe(true);
  });

  it("refuses anything that is not a read", () => {
    for (const q of ["update accounts set x = 1", "delete from story_bank", "drop table x", "insert into x values (1)", "", "   "]) {
      expect(checkQuery(q).ok).toBe(false);
    }
  });

  it("refuses a second statement, but not a semicolon inside a string or comment", () => {
    expect(checkQuery("select 1; delete from story_bank").ok).toBe(false);
    expect(checkQuery("select ';' as s").ok).toBe(true);
    expect(checkQuery("select $$a;b$$ as s").ok).toBe(true);
    expect(checkQuery('select 1 as "x;y"').ok).toBe(true);
    expect(checkQuery("select 1 -- ; trailing note").ok).toBe(true);
    expect(checkQuery("select 1 /* ; */").ok).toBe(true);
  });

  it("refuses brackets that would close the wrapper early", () => {
    expect(checkQuery("select 1) q limit 1) t").ok).toBe(false);
    expect(checkQuery("select (1").ok).toBe(false);
    expect(checkQuery("select ')' as s").ok).toBe(true);
  });

  it("refuses a query that is too long", () => {
    expect(checkQuery("select " + "1,".repeat(5000) + "1").ok).toBe(false);
  });
});

describe("names and values", () => {
  it("quotes plain names and refuses anything else", () => {
    expect(ident("story_bank")).toBe('"story_bank"');
    expect(() => ident('a"; drop table x; --')).toThrow();
    expect(() => ident("a b")).toThrow();
    expect(() => ident("")).toThrow();
  });

  it("writes values as literals with quotes doubled", () => {
    expect(literal("it's")).toBe("'it''s'");
    expect(literal(5)).toBe("5");
    expect(literal(true)).toBe("true");
    expect(literal(null)).toBe("null");
    expect(() => literal(Number.NaN)).toThrow();
  });

  it("builds filters joined by AND", () => {
    expect(
      whereClause([
        { column: "status", op: "eq", value: "new" },
        { column: "judge_score", op: "gte", value: 8 },
        { column: "theme", op: "in", value: ["a", "b"] },
        { column: "reviewed_at", op: "is_null" },
      ]),
    ).toBe(` where "status" = 'new' and "judge_score" >= 8 and "theme" in ('a', 'b') and "reviewed_at" is null`);
    expect(whereClause(undefined)).toBe("");
    expect(() => whereClause([{ column: "x", op: "eq" }])).toThrow();
    expect(() => whereClause([{ column: "x", op: "eq", value: [1] }])).toThrow();
  });

  it("builds a rows query, a count and a paged query", () => {
    expect(rowsQuery({ table: "story_bank", columns: ["id", "title"], orderBy: ["id"], desc: true, offset: 50 })).toBe(
      'select "id", "title" from public."story_bank" order by "id" desc offset 50',
    );
    expect(countQuery("story_bank", [{ column: "status", op: "eq", value: "new" }])).toBe(
      `select count(*)::bigint as n from public."story_bank" where "status" = 'new'`,
    );
    expect(pagedQuery("select 1", 0)).toBe("select 1");
    expect(pagedQuery("select 1", 100)).toBe("select * from (select 1) s offset 100");
  });
});

describe("export links", () => {
  const key = Buffer.alloc(32, 7);
  const grant = { e: "someone@example.com", k: "table" as const, v: "story_bank", f: "csv" as const, x: Date.now() + EXPORT_TTL_MS };

  it("round-trips a signed grant", () => {
    const t = signExport(grant, key);
    expect(peekExport(t)?.v).toBe("story_bank");
    expect(verifyExport(t, key)).toEqual({ ok: true, grant });
  });

  it("refuses a changed grant, another key, or an expired link", () => {
    const t = signExport(grant, key);
    const [, sig] = t.split(".");
    const forged = `${Buffer.from(JSON.stringify({ ...grant, v: "google_accounts" })).toString("base64url")}.${sig}`;
    expect(verifyExport(forged, key).ok).toBe(false);
    expect(verifyExport(t, Buffer.alloc(32, 8)).ok).toBe(false);
    expect(verifyExport(t, key, grant.x + 1).ok).toBe(false);
    expect(verifyExport("nonsense", key).ok).toBe(false);
  });
});

describe("csvLine", () => {
  it("quotes cells with commas, quotes or line breaks", () => {
    expect(csvLine(["a", 1, null, 'say "hi"', "x,y", { k: 1 }])).toBe('a,1,,"say ""hi""","x,y","{""k"":1}"\n');
  });
});
