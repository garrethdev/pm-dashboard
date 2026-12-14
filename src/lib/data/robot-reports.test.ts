import { describe, expect, it, vi, beforeEach } from "vitest";

// Operations 15 and 16 (Garreth, 2026-12-14): the robot's day plan and its
// Friday analytics run. Read generously, refused only when what names the row
// is wrong, and a repeat lands once.

const db = vi.hoisted(() => ({
  calls: [] as { path: string; method: string; body: unknown }[],
  insert: { status: 201, body: [{ id: "7" }] as unknown },
}));

vi.mock("@/lib/data/warmup-sessions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/warmup-sessions")>()),
  sbFetch: async (path: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    db.calls.push({ path, method, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (method === "POST") return new Response(JSON.stringify(db.insert.body), { status: db.insert.status });
    if (method === "PATCH") return new Response(null, { status: 204 });
    return new Response("[]", { status: 200 });
  },
}));

const { RunnerError } = await import("@/lib/data/warmup-runs");
const { parseRobotDay, parseAnalyticsRun } = await import("@/lib/warmup-runner-api");
const { writeRobotDay, writeAnalyticsRun, ANALYTICS_LOG_MAX_CHARS } = await import("@/lib/data/robot-reports");

const now = new Date("2026-12-18T18:00:00Z");

const day = {
  date: "2026-12-18",
  robotVersion: "warmup-runner-2026-12-14-abc1234",
  plannedAt: "2026-12-18T16:58:00.000Z",
  warmups: 12,
  phones: ["25", "26", "28"],
  analyticsSetting: { day: "friday", window: ["12:00", "15:00"], warmupWindow: "1", timezone: null, accounts: "all" },
  analyticsSlots: [
    {
      deviceId: "25",
      startsAt: "2026-12-18T17:07:00.000Z",
      windowEnd: "2026-12-18T20:00:00.000Z",
      takesWindow: { from: "2026-12-18T17:00:00.000Z", to: "2026-12-18T20:00:00.000Z" },
    },
  ],
};

const run = {
  date: "2026-12-18",
  deviceId: "25",
  planned: "12:07",
  startedAt: "2026-12-18T17:07:00.000Z",
  endedAt: "2026-12-18T17:40:00.000Z",
  outcome: "finished",
  note: null,
  robotVersion: "warmup-runner-2026-12-14-abc1234",
  accounts: [
    {
      accountId: "186",
      handle: "ander_sonsophie14",
      platform: "instagram",
      startedAt: "2026-12-18T17:07:30.000Z",
      endedAt: "2026-12-18T17:20:00.000Z",
      outcome: "finished",
      note: null,
      ended: "end_of_grid",
      posts: 9,
      read: 8,
      skipped: 1,
      problems: 0,
      screenshots: 18,
      uploaded: 18,
      viewers: "read",
    },
  ],
  log: '{"msg":"analytics slot started"}\n{"msg":"analytics slot over"}',
};

function code(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    return err instanceof RunnerError ? err.code : "not a RunnerError";
  }
  return undefined;
}

beforeEach(() => {
  db.calls = [];
  db.insert = { status: 201, body: [{ id: "7" }] };
});

describe("the day's plan", () => {
  it("reads what the robot sends", () => {
    expect(parseRobotDay(day, now)).toEqual({
      day: "2026-12-18",
      plannedAt: "2026-12-18T16:58:00.000Z",
      robotVersion: "warmup-runner-2026-12-14-abc1234",
      warmups: 12,
      phones: ["25", "26", "28"],
      analyticsSetting: { day: "friday", window: ["12:00", "15:00"], warmupWindow: "1", timezone: null, accounts: "all" },
      analyticsSlots: day.analyticsSlots,
    });
  });

  it("keeps a missing Friday setting as none, which is what we need to see", () => {
    const parsed = parseRobotDay({ ...day, analyticsSetting: null, analyticsSlots: [] }, now);
    expect(parsed.analyticsSetting).toBeNull();
    expect(parsed.analyticsSlots).toEqual([]);
  });

  it("refuses a day far from today or a plan from days ago", () => {
    expect(code(() => parseRobotDay({ ...day, date: "2026-12-01" }, now))).toBe("invalid_body");
    expect(code(() => parseRobotDay({ ...day, date: "2026-02-30" }, now))).toBe("invalid_body");
    expect(code(() => parseRobotDay({ ...day, plannedAt: "2026-12-15T00:00:00Z" }, now))).toBe("invalid_body");
    expect(code(() => parseRobotDay({ ...day, warmups: -1 }, now))).toBe("invalid_body");
  });

  it("stores it, and a repeat lands once", async () => {
    expect(await writeRobotDay(parseRobotDay(day, now))).toEqual({ id: "7", alreadyReported: false });
    expect(db.calls[0]).toMatchObject({ method: "POST", body: { day: "2026-12-18", warmups: 12 } });
    db.insert = { status: 409, body: { code: "23505" } };
    expect(await writeRobotDay(parseRobotDay(day, now))).toEqual({ id: null, alreadyReported: true });
  });
});

describe("the Friday analytics run", () => {
  it("reads what the robot sends", () => {
    const parsed = parseAnalyticsRun(run, now);
    expect(parsed).toMatchObject({ day: "2026-12-18", deviceId: "25", planned: "12:07", outcome: "finished" });
    expect(parsed.accounts).toEqual(run.accounts);
    expect(parsed.log).toBe(run.log);
  });

  it("accepts a slot skipped before it started", () => {
    const parsed = parseAnalyticsRun({ ...run, startedAt: null, outcome: "skipped", note: "no phone", accounts: [] }, now);
    expect(parsed).toMatchObject({ startedAt: null, outcome: "skipped", note: "no phone" });
  });

  it("cuts long text rather than losing the run", () => {
    const parsed = parseAnalyticsRun(
      { ...run, note: "x".repeat(5000), log: "a".repeat(ANALYTICS_LOG_MAX_CHARS) + "THE END" },
      now,
    );
    expect(parsed.note).toHaveLength(2000);
    expect(parsed.log).toHaveLength(ANALYTICS_LOG_MAX_CHARS);
    expect(parsed.log?.endsWith("THE END")).toBe(true);
  });

  it("drops an account entry it cannot read, and keeps the rest", () => {
    const parsed = parseAnalyticsRun({ ...run, accounts: ["junk", run.accounts[0], { posts: -3 }] }, now);
    expect(parsed.accounts).toHaveLength(2);
    expect(parsed.accounts[1]).toMatchObject({ posts: 0, handle: null });
  });

  it("refuses what names the row when it is wrong", () => {
    expect(code(() => parseAnalyticsRun({ ...run, planned: "noon" }, now))).toBe("invalid_body");
    expect(code(() => parseAnalyticsRun({ ...run, deviceId: "phone 1" }, now))).toBe("invalid_body");
    expect(code(() => parseAnalyticsRun({ ...run, outcome: "stopped" }, now))).toBe("invalid_body");
    expect(code(() => parseAnalyticsRun({ ...run, startedAt: "2026-12-18T18:00:00Z" }, now))).toBe("invalid_body");
  });

  it("stores it, clears month-old logs, and a repeat lands once without clearing", async () => {
    expect(await writeAnalyticsRun(parseAnalyticsRun(run, now), now)).toEqual({ id: "7", alreadyReported: false });
    expect(db.calls.map((c) => c.method)).toEqual(["POST", "PATCH"]);
    expect(db.calls[1].path).toContain("ended_at=lt.2026-11-18");
    db.calls = [];
    db.insert = { status: 409, body: { code: "23505" } };
    expect(await writeAnalyticsRun(parseAnalyticsRun(run, now), now)).toEqual({ id: null, alreadyReported: true });
    expect(db.calls.map((c) => c.method)).toEqual(["POST"]);
  });

  it("says plainly when the phone does not exist", async () => {
    db.insert = { status: 409, body: { code: "23503" } };
    await expect(writeAnalyticsRun(parseAnalyticsRun(run, now), now)).rejects.toMatchObject({ code: "not_found" });
  });
});
