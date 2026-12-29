import { describe, expect, it } from "vitest";
import { parseCommentTarget, postsCovered, sumWeek } from "@/lib/data/comment-week";

const order = (ordered_at: string, order_cost: string | number = "3.99") => ({ ordered_at, order_cost, order_quantity: 10 });

describe("sumWeek", () => {
  it("counts Sunday to Saturday in New York", () => {
    const rows = [order("2026-12-27T04:59:00Z"), order("2026-12-27T05:01:00Z"), order("2026-12-29T05:50:00Z", 3.72)];
    // 04:59 UTC on Sunday is still Saturday in New York.
    expect(sumWeek(rows, new Date("2026-12-29T07:00:00Z"))).toEqual({ posts: 2, comments: 20, spent: 7.71 });
    // Late Saturday in New York is already Sunday in UTC: still the same week.
    expect(sumWeek(rows, new Date("2027-01-03T04:30:00Z")).posts).toBe(2);
    expect(sumWeek(rows, new Date("2027-01-03T05:30:00Z")).posts).toBe(0);
  });
});

describe("the target", () => {
  it("takes whole numbers in range only", () => {
    expect(parseCommentTarget(30, 120)).toEqual({ posts: 30, budget: 120 });
    for (const [p, b] of [[0, 120], [71, 120], [2.5, 120], ["30", 120], [30, 0], [30, 1001], [30, null]]) expect(parseCommentTarget(p, b)).toBeNull();
  });
  it("knows how many posts a budget pays for", () => {
    expect(postsCovered(120, 10)).toBe(30);
    expect(postsCovered(56, 10)).toBe(14);
    expect(postsCovered(120, 30)).toBe(10);
  });
});
