import { describe, expect, it } from "vitest";
import {
  daysBothWarmupsDone,
  hasHeldBackStreak,
  hasZeroStreak,
  missedWarmupDays,
  restoreCopy,
  settleOpenHold,
  startCopy,
  type PostRead,
  type SessionLite,
} from "./auto-hold-rules";

const SUNDAY_OFF = [0];

/** One reading of a post, taken `ageHours` after it went up. */
function read(postId: string, postedAt: string, views: number | null, ageHours = 24): PostRead {
  return {
    postId,
    postedAt,
    views,
    readAt: new Date(Date.parse(postedAt) + ageHours * 3_600_000).toISOString(),
  };
}

describe("three 0-view posts in a row", () => {
  it("fires when the newest three all read 0", () => {
    const reads = [
      read("a", "2026-11-20T15:00:00Z", 0),
      read("b", "2026-11-21T15:00:00Z", 0),
      read("c", "2026-11-22T15:00:00Z", 0),
      read("old", "2026-11-10T15:00:00Z", 500),
    ];
    expect(hasZeroStreak(reads)).toBe(true);
  });

  it("does not fire when one of the three has views", () => {
    const reads = [
      read("a", "2026-11-20T15:00:00Z", 0),
      read("b", "2026-11-21T15:00:00Z", 3),
      read("c", "2026-11-22T15:00:00Z", 0),
    ];
    expect(hasZeroStreak(reads)).toBe(false);
  });

  it("takes the best reading of a post, so a later read with views clears it", () => {
    const reads = [
      read("a", "2026-11-20T15:00:00Z", 0),
      read("b", "2026-11-21T15:00:00Z", 0),
      read("c", "2026-11-22T15:00:00Z", 0, 13),
      read("c", "2026-11-22T15:00:00Z", 40, 30),
    ];
    expect(hasZeroStreak(reads)).toBe(false);
  });

  it("waits for a post read too soon after it went up", () => {
    const reads = [
      read("a", "2026-11-20T15:00:00Z", 0),
      read("b", "2026-11-21T15:00:00Z", 0),
      read("c", "2026-11-22T15:00:00Z", 0, 5),
    ];
    expect(hasZeroStreak(reads)).toBe(false);
  });

  it("needs three posts", () => {
    expect(hasZeroStreak([read("a", "2026-11-20T15:00:00Z", 0), read("b", "2026-11-21T15:00:00Z", 0)])).toBe(false);
  });

  it("ignores the posts from before a hold ended", () => {
    const reads = [
      read("a", "2026-11-20T15:00:00Z", 0),
      read("b", "2026-11-21T15:00:00Z", 0),
      read("c", "2026-11-22T15:00:00Z", 0),
      read("d", "2026-11-26T15:00:00Z", 0),
    ];
    expect(hasZeroStreak(reads, "2026-11-25T18:00:00+00:00")).toBe(false);
    const more = [...reads, read("e", "2026-11-27T15:00:00Z", 0), read("f", "2026-11-28T15:00:00Z", 0)];
    expect(hasZeroStreak(more, "2026-11-25T18:00:00+00:00")).toBe(true);
  });
});

describe("working days the robot missed", () => {
  // 2026-11-23 is a Monday.
  const at = (s: string) => new Date(s);

  it("counts full days between the last warmup and today, not today", () => {
    // Warmed Monday afternoon; checked early Thursday: Tue and Wed missed.
    expect(missedWarmupDays("2026-11-23T19:00:00Z", null, at("2026-11-26T05:30:00Z"), SUNDAY_OFF)).toBe(2);
    // Checked early Wednesday: only Tuesday missed.
    expect(missedWarmupDays("2026-11-23T19:00:00Z", null, at("2026-11-25T05:30:00Z"), SUNDAY_OFF)).toBe(1);
  });

  it("does not count Sunday", () => {
    // Warmed Friday 11-21; checked early Monday 11-24: Saturday missed, Sunday off.
    expect(missedWarmupDays("2026-11-21T19:00:00Z", null, at("2026-11-24T05:30:00Z"), SUNDAY_OFF)).toBe(1);
  });

  it("is 0 when warmed yesterday or today", () => {
    expect(missedWarmupDays("2026-11-24T19:00:00Z", null, at("2026-11-25T05:30:00Z"), SUNDAY_OFF)).toBe(0);
    expect(missedWarmupDays("2026-11-25T06:00:00Z", null, at("2026-11-25T08:00:00Z"), SUNDAY_OFF)).toBe(0);
  });

  it("counts from the move onto the phone when never warmed, and says nothing with neither", () => {
    expect(missedWarmupDays(null, "2026-11-23T19:00:00Z", at("2026-11-26T05:30:00Z"), SUNDAY_OFF)).toBe(2);
    expect(missedWarmupDays(null, null, at("2026-11-26T05:30:00Z"), SUNDAY_OFF)).toBeNull();
  });
});

/** A hand warmup at a New York afternoon on `day`. */
function hand(day: string, sessionNo: number, minutes = 15, mode: "manual" | "script" = "manual"): SessionLite {
  return { startedAt: `${day}T19:00:00Z`, minutes, sessionNo, mode };
}

describe("days with both warmups done by hand", () => {
  it("counts a day only when both warmups reach 8 minutes", () => {
    const s = [hand("2026-11-25", 1), hand("2026-11-25", 2), hand("2026-11-26", 1), hand("2026-11-26", 2, 7)];
    expect(daysBothWarmupsDone(s, "2026-11-25")).toBe(1);
  });

  it("adds minutes up across rows of the same warmup", () => {
    const s = [hand("2026-11-25", 1), hand("2026-11-25", 2, 5), hand("2026-11-25", 2, 3)];
    expect(daysBothWarmupsDone(s, "2026-11-25")).toBe(1);
  });

  it("leaves out days before the hold and the robot's warmups", () => {
    const s = [
      hand("2026-11-24", 1),
      hand("2026-11-24", 2),
      hand("2026-11-25", 1, 15, "script"),
      hand("2026-11-25", 2, 15, "script"),
    ];
    expect(daysBothWarmupsDone(s, "2026-11-25")).toBe(0);
  });
});

describe("settling an open hold", () => {
  const paused = { isActive: true, postingPaused: true, warmupMode: "manual" as const };
  const twoDays = [hand("2026-11-25", 1), hand("2026-11-25", 2), hand("2026-11-26", 1), hand("2026-11-26", 2)];

  it("puts a zero-views hold back after 2 days of hand warmups, not 1", () => {
    const hold = { rule: "zero_views" as const, startDay: "2026-11-25", daysNeeded: 2 };
    expect(settleOpenHold(hold, paused, twoDays.slice(0, 2))).toBeNull();
    expect(settleOpenHold(hold, paused, twoDays)).toBe("restored");
  });

  it("counts a TikTok hand warmup from 5 minutes, any other app's from 8 (2026-12-23)", () => {
    const hold = { rule: "robot_failing" as const, startDay: "2026-11-25", daysNeeded: 1 };
    const manual = { isActive: true, postingPaused: false, warmupMode: "manual" as const };
    const five = [hand("2026-11-25", 1, 5)];
    expect(settleOpenHold(hold, { ...manual, platform: "tiktok" }, five)).toBe("restored");
    expect(settleOpenHold(hold, { ...manual, platform: "instagram" }, five)).toBeNull();
  });

  it("puts a robot-failing hold back after 1 day", () => {
    const hold = { rule: "robot_failing" as const, startDay: "2026-11-25", daysNeeded: 1 };
    const manual = { isActive: true, postingPaused: false, warmupMode: "manual" as const };
    expect(settleOpenHold(hold, manual, twoDays.slice(0, 2))).toBe("restored");
  });

  it("puts a robot-failing hold back after ONE hand warmup, either one (Czedrick, 2026-12-07)", () => {
    const hold = { rule: "robot_failing" as const, startDay: "2026-11-25", daysNeeded: 1 };
    const manual = { isActive: true, postingPaused: false, warmupMode: "manual" as const };
    // Only the evening warmup, the way Yurie logs them.
    expect(settleOpenHold(hold, manual, [hand("2026-11-26", 2)])).toBe("restored");
    expect(settleOpenHold(hold, manual, [hand("2026-11-26", 1)])).toBe("restored");
    // Not yet: too short, the robot's own, or before the hold started.
    expect(settleOpenHold(hold, manual, [hand("2026-11-26", 2, 7)])).toBeNull();
    expect(settleOpenHold(hold, manual, [hand("2026-11-26", 2, 15, "script")])).toBeNull();
    expect(settleOpenHold(hold, manual, [hand("2026-11-24", 2)])).toBeNull();
  });

  it("still needs both warmups on each day for a zero-views hold", () => {
    const hold = { rule: "zero_views" as const, startDay: "2026-11-25", daysNeeded: 2 };
    const oneADay = [hand("2026-11-25", 2), hand("2026-11-26", 2)];
    expect(settleOpenHold(hold, paused, oneADay)).toBeNull();
  });

  it("steps aside when somebody changed the account by hand", () => {
    const zero = { rule: "zero_views" as const, startDay: "2026-11-25", daysNeeded: 2 };
    expect(settleOpenHold(zero, { ...paused, postingPaused: false }, [])).toBe("overridden");
    const robot = { rule: "robot_failing" as const, startDay: "2026-11-25", daysNeeded: 1 };
    expect(settleOpenHold(robot, { ...paused, warmupMode: "script" }, [])).toBe("overridden");
  });

  it("never puts back a retire-asked account on its own", () => {
    const again = { rule: "zero_views_again" as const, startDay: "2026-11-25", daysNeeded: null };
    expect(settleOpenHold(again, paused, twoDays)).toBeNull();
  });

  it("closes the hold when the account is retired", () => {
    const hold = { rule: "zero_views" as const, startDay: "2026-11-25", daysNeeded: 2 };
    expect(settleOpenHold(hold, { ...paused, isActive: false }, [])).toBe("retired");
    expect(settleOpenHold(hold, null, [])).toBe("retired");
  });
});

describe("TikTok held back the last 3 posts", () => {
  const held = (postId: string, postedAt: string, heldBack: boolean): PostRead => ({
    ...read(postId, postedAt, 40, 2),
    heldBack,
  });

  it("fires when the newest three are all held back, even with a few views and read early", () => {
    const reads = [
      held("a", "2026-12-08T15:00:00Z", true),
      held("b", "2026-12-09T15:00:00Z", true),
      held("c", "2026-12-10T15:00:00Z", true),
      held("old", "2026-12-01T15:00:00Z", false),
    ];
    expect(hasHeldBackStreak(reads)).toBe(true);
  });

  it("does not fire on 2 of 3 (that only names the account collapsing)", () => {
    const reads = [
      held("a", "2026-12-08T15:00:00Z", true),
      held("b", "2026-12-09T15:00:00Z", false),
      held("c", "2026-12-10T15:00:00Z", true),
    ];
    expect(hasHeldBackStreak(reads)).toBe(false);
  });

  it("ignores posts from before the last hold ended", () => {
    const reads = [
      held("a", "2026-12-08T15:00:00Z", true),
      held("b", "2026-12-09T15:00:00Z", true),
      held("c", "2026-12-10T15:00:00Z", true),
    ];
    expect(hasHeldBackStreak(reads, "2026-12-08T18:00:00Z")).toBe(false);
  });

  it("names the reason in the bell", () => {
    expect(startCopy("zero_views", "@x", undefined, "TikTok held back the last 3 posts").title).toBe(
      "@x paused: TikTok held back the last 3 posts",
    );
    expect(startCopy("zero_views", "@x").title).toBe("@x paused: last 3 posts got 0 views");
    expect(startCopy("zero_views_again", "@x", undefined, "TikTok held back the last 3 posts").title).toBe(
      "@x held back again. Retire it?",
    );
  });
});

describe("the 7-day plan's hold (plan_views)", () => {
  const hold = { rule: "plan_views" as const, startDay: "2026-12-30", daysNeeded: null };

  it("stays open while posting is paused, whatever warmups are done", () => {
    const sessions: SessionLite[] = [
      { startedAt: "2026-12-30T15:00:00Z", minutes: 20, sessionNo: 1, mode: "manual" },
      { startedAt: "2026-12-30T20:00:00Z", minutes: 20, sessionNo: 2, mode: "manual" },
    ];
    expect(settleOpenHold(hold, { isActive: true, postingPaused: true, warmupMode: "script" }, sessions)).toBeNull();
  });

  it("steps aside when somebody unpauses it by hand", () => {
    expect(settleOpenHold(hold, { isActive: true, postingPaused: false, warmupMode: "script" }, [])).toBe("overridden");
  });

  it("ends as retired when the account is retired", () => {
    expect(settleOpenHold(hold, { isActive: false, postingPaused: true, warmupMode: "script" }, [])).toBe("retired");
  });

  it("says posting is paused and the plan starts again, and nothing about Manual", () => {
    const copy = startCopy("plan_views", "@nora", undefined, "3 of 5 posts since going live got 10 views or fewer");
    expect(copy.title).toBe("@nora paused: 3 of 5 posts since going live got 10 views or fewer");
    expect(copy.body).not.toMatch(/Manual/);
    expect(restoreCopy("plan_views", "@nora", "script").title).toBe("@nora posting again");
  });
});
