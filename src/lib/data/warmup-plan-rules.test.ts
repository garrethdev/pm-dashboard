import { describe, expect, it } from "vitest";
import type { PostRead } from "./auto-hold-rules";
import {
  addDays,
  canGoLiveByItself,
  finishedWarmups,
  firstFinishedDay,
  goLiveDueOn,
  goLiveItem,
  inWatch,
  mondayOf,
  planStatus,
  planViewsCollapsed,
  weeklyCounts,
} from "./warmup-plan-rules";

/** 3pm New York in December (UTC-5). */
function at(day: string, hour = 20): string {
  return `${day}T${String(hour).padStart(2, "0")}:00:00Z`;
}

function read(postId: string, postedAt: string, views: number | null, ageHours = 24): PostRead {
  return {
    postId,
    postedAt,
    views,
    readAt: new Date(Date.parse(postedAt) + ageHours * 3_600_000).toISOString(),
  };
}

describe("go-live date", () => {
  it("is day 8: started the 16th, due the 23rd", () => {
    expect(goLiveDueOn("2026-12-16")).toBe("2026-12-23");
  });
  it("moves across a month end", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });
});

describe("finished warmups", () => {
  it("adds minutes up per day and session, and counts the ones that reach 15", () => {
    const sessions = [
      { startedAt: at("2026-12-16", 14), minutes: 10, sessionNo: 1 },
      { startedAt: at("2026-12-16", 15), minutes: 6, sessionNo: 1 }, // 16 -> finished
      { startedAt: at("2026-12-16", 20), minutes: 14, sessionNo: 2 }, // 14 -> not
      { startedAt: at("2026-12-17", 14), minutes: 20, sessionNo: 1 }, // finished
      { startedAt: at("2026-12-17", 20), minutes: 15, sessionNo: 2 }, // finished
    ];
    expect(finishedWarmups(sessions, "2026-12-16")).toBe(3);
  });

  it("leaves out warmups before the plan started", () => {
    const sessions = [
      { startedAt: at("2026-12-15", 14), minutes: 20, sessionNo: 1 },
      { startedAt: at("2026-12-16", 14), minutes: 20, sessionNo: 1 },
    ];
    expect(finishedWarmups(sessions, "2026-12-16")).toBe(1);
  });

  it("puts a late-evening warmup on its New York day, not the UTC one", () => {
    // 11pm New York on the 15th is 04:00 UTC on the 16th.
    const sessions = [{ startedAt: "2026-12-16T04:00:00Z", minutes: 20, sessionNo: 2 }];
    expect(finishedWarmups(sessions, "2026-12-16")).toBe(0);
  });
});

describe("first finished warmup", () => {
  it("is the earliest day with a session that reached 15 minutes", () => {
    const sessions = [
      { startedAt: at("2026-12-10", 14), minutes: 8, sessionNo: 1 }, // not finished
      { startedAt: at("2026-12-12", 14), minutes: 16, sessionNo: 2 },
      { startedAt: at("2026-12-11", 14), minutes: 9, sessionNo: 1 },
      { startedAt: at("2026-12-11", 15), minutes: 9, sessionNo: 1 }, // 18 together
    ];
    expect(firstFinishedDay(sessions)).toBe("2026-12-11");
  });
  it("is null with nothing finished", () => {
    expect(firstFinishedDay([{ startedAt: at("2026-12-11"), minutes: 5, sessionNo: 1 }])).toBeNull();
  });
});

describe("plan status", () => {
  const plan = { startedOn: "2026-12-16", wentLiveOn: null };

  it("is warming before day 8", () => {
    const s = planStatus(plan, 12, "2026-12-22");
    expect(s.stage).toBe("warming");
    expect(s.planDay).toBe(7);
    expect(s.dueOn).toBe("2026-12-23");
  });

  it("is due on day 8 with 10 finished warmups", () => {
    expect(planStatus(plan, 10, "2026-12-23").stage).toBe("due");
  });

  it("waits on day 8 with fewer than 10", () => {
    const s = planStatus(plan, 9, "2026-12-23");
    expect(s.stage).toBe("waiting");
    expect(s.finished).toBe(9);
    expect(s.needed).toBe(10);
  });

  it("counts posting weeks from the go-live day", () => {
    const live = { startedOn: "2026-12-16", wentLiveOn: "2026-12-23" };
    expect(planStatus(live, 10, "2026-12-23").postingWeek).toBe(1);
    expect(planStatus(live, 10, "2026-12-29").postingWeek).toBe(1);
    expect(planStatus(live, 10, "2026-12-30").postingWeek).toBe(2);
    expect(planStatus(live, 10, "2027-01-05").postingWeek).toBe(2);
    expect(planStatus(live, 10, "2027-01-06").postingWeek).toBe(3);
  });

  it("watches for 21 days after going live", () => {
    expect(inWatch("2026-12-23", "2026-12-23")).toBe(true);
    expect(inWatch("2026-12-23", "2027-01-12")).toBe(true); // day 20
    expect(inWatch("2026-12-23", "2027-01-13")).toBe(false); // day 21
    expect(inWatch(null, "2026-12-23")).toBe(false);
    expect(planStatus({ startedOn: "2026-12-16", wentLiveOn: "2026-12-23" }, 10, "2027-01-12").watchUntil).toBe(
      "2027-01-12",
    );
  });
});

describe("go-live to-do item", () => {
  const plan = { startedOn: "2026-12-16", wentLiveOn: null };

  it("asks to go live when due with 10 warmups", () => {
    const item = goLiveItem("205", "Profile 103", planStatus(plan, 11, "2026-12-23"));
    expect(item?.kind).toBe("golive");
    expect(item?.label).toBe("Go live: unpause posting and set up its Facebook mirror");
    expect(item?.goLive).toEqual({ profile: "Profile 103", ready: true, finished: 11, needed: 10, dueOn: "2026-12-23" });
  });

  it("only says how many while it waits for warmups", () => {
    const item = goLiveItem("205", "Profile 103", planStatus(plan, 7, "2026-12-24"));
    expect(item?.label).toBe("Go live waits: 7 of 10 warmups finished");
    expect(item?.goLive?.ready).toBe(false);
  });

  it("is not on the list before day 8 or once live", () => {
    expect(goLiveItem("205", "Profile 103", planStatus(plan, 12, "2026-12-22"))).toBeNull();
    expect(goLiveItem("205", "Profile 103", planStatus({ ...plan, wentLiveOn: "2026-12-23" }, 12, "2026-12-24"))).toBeNull();
  });

  it("keeps a big account id as text", () => {
    expect(goLiveItem("27175482375425142", "Profile 8", planStatus(plan, 10, "2026-12-23"))?.id).toBe(
      "gl27175482375425142",
    );
  });
});

describe("going live by itself (morning run)", () => {
  it("goes live when due on a working day with no hold open", () => {
    expect(canGoLiveByItself("due", true, [])).toBe(true);
  });

  it("waits before day 8, short of 10 warmups, and once live", () => {
    expect(canGoLiveByItself("warming", true, [])).toBe(false);
    expect(canGoLiveByItself("waiting", true, [])).toBe(false);
    expect(canGoLiveByItself("live", true, [])).toBe(false);
  });

  it("waits on the day off", () => {
    expect(canGoLiveByItself("due", false, [])).toBe(false);
  });

  it("waits while another hold is open, but not for the plan's own", () => {
    expect(canGoLiveByItself("due", true, ["robot_failing"])).toBe(false);
    expect(canGoLiveByItself("due", true, ["plan_views"])).toBe(true);
  });
});

describe("go-live day to-do item", () => {
  const live = { startedOn: "2026-12-16", wentLiveOn: "2026-12-23" };

  it("asks for the Facebook mirror on the go-live day, with no button", () => {
    const item = goLiveItem("205", "Profile 103", planStatus(live, 12, "2026-12-23"), true);
    expect(item?.label).toBe("Went live today: set up its Facebook mirror");
    expect(item?.goLive?.ready).toBe(false);
    expect(item?.goLive?.live).toBe(true);
  });

  it("is gone the day after", () => {
    expect(goLiveItem("205", "Profile 103", planStatus(live, 12, "2026-12-24"), false)).toBeNull();
  });
});

describe("plan health check (plan_views)", () => {
  const live = "2026-12-23";

  it("trips at 40% low with 3 or more read posts", () => {
    const reads = [
      read("a", at("2026-12-23"), 4),
      read("b", at("2026-12-24"), 300),
      read("c", at("2026-12-25"), 9),
      read("d", at("2026-12-26"), 120),
      read("e", at("2026-12-27"), 80),
    ];
    const v = planViewsCollapsed(reads, live);
    expect(v.read).toBe(5);
    expect(v.low).toBe(2);
    expect(v.trip).toBe(true);
    expect(v.why).toBe("2 of 5 posts since going live got 10 views or fewer");
  });

  it("does not trip under 40%", () => {
    const reads = [
      read("a", at("2026-12-23"), 4),
      read("b", at("2026-12-24"), 300),
      read("c", at("2026-12-25"), 50),
    ];
    expect(planViewsCollapsed(reads, live).trip).toBe(false);
  });

  it("needs 3 read posts before judging the share", () => {
    const reads = [read("a", at("2026-12-23"), 5), read("b", at("2026-12-24"), 7)];
    const v = planViewsCollapsed(reads, live);
    expect(v.low).toBe(2);
    expect(v.trip).toBe(false);
  });

  it("trips on a posting day where every post got 0 views", () => {
    const reads = [read("a", at("2026-12-23"), 0)];
    const v = planViewsCollapsed(reads, live);
    expect(v.trip).toBe(true);
    expect(v.zeroDay).toBe("2026-12-23");
    expect(v.why).toBe("every post on 2026-12-23 got 0 views");
  });

  it("does not call a day 0-view while one of its posts has views", () => {
    const reads = [read("a", at("2026-12-23", 16), 0), read("b", at("2026-12-23", 20), 200)];
    expect(planViewsCollapsed(reads, live).zeroDay).toBeNull();
  });

  it("does not trust a read taken under 12 hours after posting", () => {
    const reads = [read("a", at("2026-12-23"), 0, 3)];
    const v = planViewsCollapsed(reads, live);
    expect(v.read).toBe(0);
    expect(v.trip).toBe(false);
  });

  it("takes a post's best trusted reading", () => {
    const reads = [read("a", at("2026-12-23"), 0, 13), read("a", at("2026-12-23"), 40, 30)];
    expect(planViewsCollapsed(reads, live).zeroDay).toBeNull();
  });

  it("ignores posts from before going live", () => {
    const reads = [
      read("old1", at("2026-12-10"), 0),
      read("old2", at("2026-12-11"), 0),
      read("old3", at("2026-12-12"), 0),
      read("a", at("2026-12-23"), 400),
    ];
    const v = planViewsCollapsed(reads, live);
    expect(v.read).toBe(1);
    expect(v.trip).toBe(false);
  });
});

describe("weekly count", () => {
  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-12-16")).toBe("2026-12-14"); // a Wednesday
    expect(mondayOf("2026-12-14")).toBe("2026-12-14");
    expect(mondayOf("2026-12-20")).toBe("2026-12-14"); // Sunday belongs to the week before it
  });

  it("counts each account into the week each thing happened, newest week first", () => {
    const weeks = weeklyCounts(
      [
        { firstWarmup: "2026-12-11", wentLive: "2026-12-15", banned: null },
        { firstWarmup: "2026-12-14", wentLive: null, banned: "2026-12-16" },
        { firstWarmup: "2026-09-01", wentLive: "2026-09-10", banned: null }, // too old
      ],
      "2026-12-16",
    );
    expect(weeks).toHaveLength(8);
    expect(weeks[0]).toEqual({ weekOf: "2026-12-14", started: 1, wentLive: 1, lost: 1 });
    expect(weeks[1]).toEqual({ weekOf: "2026-12-07", started: 1, wentLive: 0, lost: 0 });
    expect(weeks[7]!.weekOf).toBe("2026-10-26");
    expect(weeks.reduce((n, w) => n + w.started, 0)).toBe(2);
  });
});
