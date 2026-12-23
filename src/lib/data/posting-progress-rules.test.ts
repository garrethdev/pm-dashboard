import { describe, expect, it } from "vitest";
import {
  buildPostingProgress,
  parseWeeklyTarget,
  weekAtRisk,
  weekStartOf,
  type ProgressRow,
} from "@/lib/data/posting-progress-rules";

// Wednesday 2026-12-23, 10:00 in New York. The week is Dec 20 to Dec 26.
const NOW = new Date("2026-12-23T15:00:00Z");

function row(over: Partial<ProgressRow>): ProgressRow {
  return {
    content_type: "story_wall_video",
    status: "posted",
    post_url: "https://www.instagram.com/reel/x/",
    done_at: "2026-12-23T14:00:00Z",
    due_at: "2026-12-23T14:00:00Z",
    ...over,
  };
}

function build(rows: ProgressRow[], now = NOW, expected: number | null = 300) {
  return buildPostingProgress(rows, {
    now,
    weeklyTarget: 290,
    expected,
    labels: new Map([["story_wall_video", "Story Wall"]]),
  });
}

describe("the target", () => {
  it("is the week's; a day is measured against what is planned for it", () => {
    const p = build([
      row({}),
      row({ status: "queued", done_at: null }),
      row({ status: "queued", done_at: null, due_at: "2026-12-24T17:00:00Z" }),
    ]);
    expect(p.week.goal).toBe(290);
    expect(p.today.goal).toBe(2);
    expect(build([]).today.goal).toBe(0);
  });

  it("is at risk only when the week is heading for fewer", () => {
    expect(weekAtRisk(build([], NOW, 289))).toBe(true);
    expect(weekAtRisk(build([], NOW, 290))).toBe(false);
    // Not known is not a warning.
    expect(weekAtRisk(build([], NOW, null))).toBe(false);
  });

  it("refuses anything that is not a whole number from 1", () => {
    expect(parseWeeklyTarget(300)).toBe(300);
    for (const bad of [0, -5, 2.5, "300", null, 5001, NaN]) expect(parseWeeklyTarget(bad)).toBeNull();
  });
});

describe("the week", () => {
  it("runs Sunday to Saturday", () => {
    expect(weekStartOf("2026-12-20")).toBe("2026-12-20");
    expect(weekStartOf("2026-12-23")).toBe("2026-12-20");
    expect(weekStartOf("2026-12-26")).toBe("2026-12-20");
    expect(weekStartOf("2026-12-27")).toBe("2026-12-27");
  });

  it("uses New York days at both ends", () => {
    const p = build([
      row({ done_at: "2026-12-20T04:59:00Z" }), // Saturday 23:59
      row({ done_at: "2026-12-20T05:00:00Z" }), // Sunday 00:00
      row({ done_at: "2026-12-27T04:59:00Z" }), // Saturday 23:59
      row({ done_at: "2026-12-27T05:00:00Z" }), // next Sunday
    ]);
    expect(p.week.posted).toBe(2);
  });
});

describe("what counts", () => {
  it("counts a post on the day it went out, not the day it was due", () => {
    const p = build([row({ due_at: "2026-12-18T17:00:00Z" })]);
    expect(p.today).toMatchObject({ posted: 1, missed: 0 });
    expect(p.week).toMatchObject({ posted: 1, missed: 0 });
  });

  it("counts a posted one with no link, blank included", () => {
    expect(build([row({ post_url: null }), row({ post_url: " " }), row({})]).today).toMatchObject({
      posted: 3,
      noLink: 2,
    });
  });

  it("counts failed, and open ones whose day is over, as missed", () => {
    const p = build([
      row({ status: "failed" }),
      row({ status: "queued", done_at: null, due_at: "2026-12-22T17:00:00Z" }),
      row({ status: "failed", due_at: "2026-12-18T17:00:00Z" }), // last week's
    ]);
    expect(p.today.missed).toBe(1);
    expect(p.week.missed).toBe(2);
  });

  it("keeps open and scheduled posts apart from missed ones", () => {
    const p = build([
      row({ status: "queued", done_at: null }),
      row({ status: "scheduled", due_at: "2026-12-22T17:00:00Z" }),
      row({ status: "queued", done_at: null, due_at: "2026-12-24T17:00:00Z" }),
    ]);
    expect(p.today).toMatchObject({ posted: 0, missed: 0, toGo: 1 });
    expect(p.week).toMatchObject({ posted: 0, missed: 0, toGo: 3 });
  });

  it("leaves out a post pulled on purpose", () => {
    expect(build([row({ status: "skipped" })]).week).toMatchObject({ posted: 0, missed: 0, toGo: 0, byType: [] });
  });

  it("splits by content type, most posted first, adding up to the total", () => {
    const p = build([
      row({ content_type: "jealousy_carousel" }),
      row({}),
      row({ post_url: null }),
      row({ status: "failed" }),
    ]);
    expect(p.today.byType.map((t) => [t.label, t.posted, t.noLink, t.missed])).toEqual([
      ["Story Wall", 2, 1, 1],
      ["jealousy_carousel", 1, 0, 0],
    ]);
  });
});
