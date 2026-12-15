import { describe, expect, it } from "vitest";
import {
  MAX_OPEN_RUNS,
  blockedActions,
  chooseNewRuns,
  fitUnderCap,
  planDay,
  reasonFor,
  resting,
  stepRun,
  taskText,
  type AccountSignal,
  type Action,
  type AccountState,
  type Creator,
  type CreatorHistory,
  type PlanContext,
  type RunState,
  type TaskState,
} from "@/lib/data/hand-warmup-rules";

const SUNDAY_OFF = [0];
// 2026-12-07 is a Monday.
const MON = "2026-12-07";
const TUE = "2026-12-08";
const FRI = "2026-12-11";
const SAT = "2026-12-12";
const SUN = "2026-12-13";

function account(id: string, extra: Partial<AccountState> = {}): AccountState {
  return {
    id,
    platform: "instagram",
    is_active: true,
    banned: false,
    delivery_mode: "manual",
    device_id: 1,
    health: "healthy",
    days_since_warmup: 1,
    hasOpenHold: false,
    ...extra,
  };
}

function creators(n: number, platform = "instagram", from = 1): Creator[] {
  return Array.from({ length: n }, (_, i) => ({
    id: from + i,
    platform,
    handle: `c${from + i}`,
    displayName: null,
    followers: 1000 + i,
  }));
}

function history(followed: number[] = []): CreatorHistory {
  return { followed, handedForFollow: new Set(), usedInRun: new Map() };
}

function ctx(list: Creator[]): PlanContext {
  return { creators: list, fleetFollows: new Map(), takenToday: new Set() };
}

function run(extra: Partial<RunState> = {}): RunState {
  return {
    id: 1,
    accountId: "1",
    reason: "views_dropped",
    daysPlanned: 5,
    currentDay: 1,
    healthyChecks: 0,
    checkedOn: null,
    ...extra,
  };
}

describe("reasonFor", () => {
  it("puts the worst verdicts first and ignores pipeline verdicts", () => {
    expect(reasonFor(account("1", { health: "collapsing" }))).toBe("views_dropped");
    expect(reasonFor(account("1", { health: "shadowbanned" }))).toBe("views_dropped");
    expect(reasonFor(account("1", { health: "watch" }))).toBe("watch");
    expect(reasonFor(account("1", { health: "no data" }))).toBeNull();
    expect(reasonFor(account("1", { health: "tracking broken" }))).toBeNull();
  });

  it("uses holds and warmup gaps when the views are fine", () => {
    expect(reasonFor(account("1", { hasOpenHold: true }))).toBe("auto_hold");
    expect(reasonFor(account("1", { days_since_warmup: 4 }))).toBe("warmup_overdue");
    expect(reasonFor(account("1", { days_since_warmup: 3 }))).toBeNull();
  });

  it("never picks TikTok or an account nobody can work on", () => {
    expect(reasonFor(account("1", { platform: "tiktok", health: "collapsing" }))).toBeNull();
    expect(reasonFor(account("1", { banned: true, health: "collapsing" }))).toBeNull();
    expect(reasonFor(account("1", { device_id: null, health: "collapsing" }))).toBeNull();
    expect(reasonFor(account("1", { delivery_mode: "geelark", health: "collapsing" }))).toBeNull();
  });
});

describe("chooseNewRuns", () => {
  it("fills only the places left, worst first", () => {
    const accounts = [
      account("1", { days_since_warmup: 9 }),
      account("2", { health: "watch" }),
      account("3", { health: "collapsing" }),
      account("4", { hasOpenHold: true }),
    ];
    const open = new Set(Array.from({ length: MAX_OPEN_RUNS - 2 }, (_, i) => `x${i}`));
    const picked = chooseNewRuns(accounts, open, [], MON, SUNDAY_OFF);
    expect(picked.map((p) => [p.account.id, p.reason])).toEqual([
      ["3", "views_dropped"],
      ["2", "watch"],
    ]);
  });

  it("starts nothing on a day off", () => {
    expect(chooseNewRuns([account("1", { health: "collapsing" })], new Set(), [], SUN, SUNDAY_OFF)).toEqual([]);
  });

  it("lets an account rest after a run, longer after no recovery", () => {
    const a = account("1", { health: "collapsing" });
    expect(resting("1", [{ accountId: "1", outcome: "finished", endedOn: MON }], TUE, SUNDAY_OFF)).toBe(true);
    expect(resting("1", [{ accountId: "1", outcome: "finished", endedOn: MON }], FRI, SUNDAY_OFF)).toBe(false);
    expect(resting("1", [{ accountId: "1", outcome: "no_recovery", endedOn: MON }], FRI, SUNDAY_OFF)).toBe(true);
    expect(chooseNewRuns([a], new Set(), [{ accountId: "1", outcome: "no_recovery", endedOn: MON }], FRI, SUNDAY_OFF)).toEqual([]);
  });
});

describe("planDay", () => {
  it("gives a views run four tasks on day 1: two follows, a comment and replies", () => {
    const tasks = planDay(1, "views_dropped", "instagram", history(), ctx(creators(10)));
    expect(tasks.map((t) => t.action)).toEqual(["follow", "follow", "comment", "reply_own"]);
    expect(tasks[2]!.creatorId).toBe(tasks[0]!.creatorId);
    expect(tasks[0]!.creatorId).not.toBe(tasks[1]!.creatorId);
  });

  it("gives shorter runs fewer tasks", () => {
    expect(planDay(1, "watch", "instagram", history(), ctx(creators(10)))).toHaveLength(3);
    expect(planDay(1, "warmup_overdue", "instagram", history(), ctx(creators(10)))).toHaveLength(2);
  });

  it("never gives one creator to two accounts on the same day", () => {
    const c = ctx(creators(4));
    const a = planDay(1, "views_dropped", "instagram", history(), c);
    const b = planDay(1, "views_dropped", "instagram", history(), c);
    const followsA = a.filter((t) => t.action === "follow").map((t) => t.creatorId);
    const followsB = b.filter((t) => t.action === "follow").map((t) => t.creatorId);
    expect(followsA.some((id) => followsB.includes(id))).toBe(false);
  });

  it("never hands an account a creator it already follows to follow", () => {
    const tasks = planDay(1, "views_dropped", "instagram", history([1, 2]), ctx(creators(4)));
    const follows = tasks.filter((t) => t.action === "follow").map((t) => t.creatorId);
    expect(follows).toEqual([3, 4]);
  });

  it("goes back to creators it already follows on the later days", () => {
    const h = history([5, 6]);
    const tasks = planDay(2, "views_dropped", "instagram", h, ctx(creators(10)));
    expect(tasks.map((t) => t.action)).toEqual(["react_story", "save", "share_story", "like_more"]);
    expect(tasks.every((t) => t.creatorId === 5 || t.creatorId === 6)).toBe(true);
    // Spread over both, not all on the first.
    expect(new Set(tasks.map((t) => t.creatorId)).size).toBe(2);
  });

  it("turns a 'followed' task into a follow when the account follows nobody yet", () => {
    const tasks = planDay(2, "views_dropped", "instagram", history(), ctx(creators(10)));
    expect(tasks[0]!.action).toBe("follow");
  });

  it("never asks for more than two new follows in a day", () => {
    const tasks = planDay(2, "views_dropped", "instagram", history(), ctx(creators(10)));
    expect(tasks.filter((t) => t.action === "follow").length).toBeLessThanOrEqual(2);
  });

  it("keeps one task when there are no creators for the platform", () => {
    const tasks = planDay(1, "views_dropped", "facebook", history(), ctx(creators(10)));
    expect(tasks.map((t) => t.action)).toEqual(["reply_own"]);
  });

  it("uses Facebook pages for Facebook accounts", () => {
    const tasks = planDay(1, "views_dropped", "facebook", history(), ctx(creators(5, "facebook", 50)));
    expect(tasks[0]!.creatorId).toBe(50);
    expect(taskText("follow", "facebook", "c50")).toBe("Follow c50 and react to 2 of its posts");
    expect(taskText("follow", "instagram", "c1")).toBe("Follow @c1 and like 2 of her posts");
  });
});

describe("stepRun", () => {
  const flagged = account("1", { health: "collapsing" });
  const done = (dayNo: number, dueDate: string): TaskState => ({ id: dayNo, dayNo, dueDate, status: "done" });
  const open = (dayNo: number, dueDate: string): TaskState => ({ id: dayNo, dayNo, dueDate, status: "todo" });

  it("plans the next day once the last one is ticked", () => {
    expect(stepRun(run(), flagged, [done(1, MON)], TUE, SUNDAY_OFF)).toMatchObject({ kind: "plan", dayNo: 2 });
  });

  it("does nothing more when today is already planned", () => {
    expect(stepRun(run(), flagged, [open(1, TUE)], TUE, SUNDAY_OFF)).toMatchObject({ kind: "wait" });
  });

  it("carries an unticked day over instead of moving on", () => {
    expect(stepRun(run(), flagged, [open(1, MON)], TUE, SUNDAY_OFF)).toMatchObject({ kind: "wait" });
  });

  it("keeps rolling an unticked day over, however long, until it is ticked", () => {
    expect(stepRun(run(), flagged, [open(1, MON)], FRI, SUNDAY_OFF)).toMatchObject({ kind: "wait", expire: [] });
    expect(stepRun(run(), flagged, [open(1, MON)], "2026-12-21", SUNDAY_OFF)).toMatchObject({ kind: "wait", expire: [] });
  });

  it("moves on once the rolled-over tasks are ticked, even as Couldn't do it", () => {
    const skipped: TaskState = { id: 1, dayNo: 1, dueDate: MON, status: "skipped" };
    expect(stepRun(run(), flagged, [skipped], FRI, SUNDAY_OFF)).toMatchObject({ kind: "plan", dayNo: 2, expire: [] });
  });

  it("ends early after two healthy readings in a row", () => {
    const healthy = account("1", { health: "healthy" });
    const first = stepRun(run({ healthyChecks: 0 }), healthy, [done(1, MON)], TUE, SUNDAY_OFF);
    expect(first).toMatchObject({ kind: "plan", healthyChecks: 1 });
    const second = stepRun(run({ healthyChecks: 1, checkedOn: TUE }), healthy, [done(1, MON)], "2026-12-09", SUNDAY_OFF);
    expect(second).toMatchObject({ kind: "end", outcome: "recovered" });
  });

  it("does not count the same day's reading twice", () => {
    const healthy = account("1", { health: "healthy" });
    expect(stepRun(run({ healthyChecks: 1, checkedOn: TUE }), healthy, [open(2, TUE)], TUE, SUNDAY_OFF)).toMatchObject({
      healthyChecks: 1,
    });
  });

  it("a bad reading sets the count back to nought", () => {
    expect(stepRun(run({ healthyChecks: 1 }), flagged, [done(1, MON)], TUE, SUNDAY_OFF)).toMatchObject({
      healthyChecks: 0,
    });
  });

  it("ends with no recovery when all days are done and it is still flagged", () => {
    expect(stepRun(run({ currentDay: 5 }), flagged, [done(5, MON)], TUE, SUNDAY_OFF)).toMatchObject({
      kind: "end",
      outcome: "no_recovery",
    });
  });

  it("ends as finished when a hold run's days are done", () => {
    const held = account("1", { hasOpenHold: true });
    expect(
      stepRun(run({ reason: "auto_hold", daysPlanned: 2, currentDay: 2 }), held, [done(2, MON)], TUE, SUNDAY_OFF),
    ).toMatchObject({ kind: "end", outcome: "finished" });
  });

  it("stops when the account can no longer be worked", () => {
    expect(stepRun(run(), account("1", { banned: true }), [open(1, MON)], TUE, SUNDAY_OFF)).toMatchObject({
      kind: "end",
      outcome: "stopped",
      expire: [1],
    });
  });

  it("plans nothing on a day off", () => {
    expect(stepRun(run(), flagged, [done(1, SAT)], SUN, SUNDAY_OFF)).toMatchObject({ kind: "wait" });
  });
});

describe("fitUnderCap", () => {
  it("keeps the day to five tasks, worst first, each account's day whole", () => {
    // Two views runs (4 each), a Facebook watch run (1), two hold runs (2 each).
    expect(fitUnderCap([4, 4, 1, 2, 2], 0)).toEqual([true, false, true, false, false]);
  });

  it("counts tasks rolled over from earlier days", () => {
    expect(fitUnderCap([4, 1], 3)).toEqual([false, true]);
    expect(fitUnderCap([1], 5)).toEqual([false]);
  });

  it("never plans an empty day", () => {
    expect(fitUnderCap([0, 2], 0)).toEqual([false, true]);
  });
});

describe("blockedActions (what people have seen, 2026-12-15)", () => {
  const note = (day: string, ...tags: string[]): AccountSignal => ({ kind: "note", day, tags });

  it("an action-blocked tick stops follows, likes, comments, replies and reposts for 3 days", () => {
    const b = blockedActions([note(MON, "action_blocked")], MON);
    expect([...b.keys()].sort()).toEqual(["comment", "follow", "like_more", "reply_own", "repost"]);
    expect(b.get("follow")).toBe("Action blocked");
    // Stories and saves are still fine.
    expect(b.has("react_story")).toBe(false);
    expect(b.has("save")).toBe(false);
    // Day 3 still blocked, day 4 free.
    expect(blockedActions([note(MON, "action_blocked")], "2026-12-09").size).toBe(5);
    expect(blockedActions([note(MON, "action_blocked")], "2026-12-10").size).toBe(0);
  });

  it("a missing story option stops story shares and reposts for 14 days", () => {
    const signals = [note(MON, "story_missing")];
    expect([...blockedActions(signals, MON).keys()].sort()).toEqual(["repost", "share_story"]);
    expect(blockedActions(signals, "2026-12-20").size).toBe(2);
    expect(blockedActions(signals, "2026-12-21").size).toBe(0);
  });

  it("reads skipped tasks the same way, but only for the action they were about", () => {
    const skip = (reason: string, action: Action): AccountSignal => ({
      kind: "skip",
      day: MON,
      reason,
      action,
    });
    expect([...blockedActions([skip("no_comments", "reply_own")], TUE).keys()]).toEqual(["reply_own"]);
    // "No comments" on some other task means nothing.
    expect(blockedActions([skip("no_comments", "comment")], TUE).size).toBe(0);
    expect([...blockedActions([skip("option_missing", "share_story")], TUE).keys()].sort()).toEqual([
      "repost",
      "share_story",
    ]);
    expect(blockedActions([skip("option_missing", "follow")], TUE).size).toBe(0);
    expect(blockedActions([skip("action_blocked", "follow")], TUE).has("comment")).toBe(true);
  });

  it("ignores the ticks that change nothing yet, and notes from the future", () => {
    expect(blockedActions([note(MON, "music_unavailable", "login_check", "looks_normal")], MON).size).toBe(0);
    expect(blockedActions([note(TUE, "action_blocked")], MON).size).toBe(0);
  });
});

describe("planDay with blocked actions", () => {
  it("leaves blocked actions out and never falls back to one", () => {
    const blocked = new Set(["follow", "comment", "like_more", "reply_own", "repost"] as const);
    // Day 1 is all follows, a comment and replies: nothing left.
    expect(planDay(1, "views_dropped", "instagram", history([1, 2]), ctx(creators(10)), blocked)).toEqual([]);
    // Day 2 keeps the story reaction, the save and the story share.
    const day2 = planDay(2, "views_dropped", "instagram", history([1, 2]), ctx(creators(10)), blocked);
    expect(day2.map((t) => t.action)).toEqual(["react_story", "save", "share_story"]);
  });

  it("does not turn a slot into a follow when follows are blocked", () => {
    // Nobody followed yet: day 2 would normally swap in new follows.
    const tasks = planDay(2, "views_dropped", "instagram", history(), ctx(creators(10)), new Set(["follow"] as const));
    expect(tasks.some((t) => t.action === "follow")).toBe(false);
  });

  it("does not hand out replies when there were no comments to reply to", () => {
    const tasks = planDay(1, "views_dropped", "instagram", history(), ctx(creators(10)), new Set(["reply_own"] as const));
    expect(tasks.map((t) => t.action)).toEqual(["follow", "follow", "comment"]);
  });
});
