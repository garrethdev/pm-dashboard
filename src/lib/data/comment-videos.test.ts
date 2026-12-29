import { describe, expect, it } from "vitest";
import { commentVideos } from "@/lib/data/comment-videos";
import type { PickedResult, Winner } from "@/lib/data/comment-strategy";

const now = new Date("2026-12-29T08:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

const pick = (id: number, status: string | null, over: Partial<PickedResult> = {}, set: Partial<NonNullable<PickedResult["set"]>> = {}): PickedResult => ({
  id, account: `a${id}`, permalink: null, contentType: "story_wall_video", postedAt: hoursAgo(5), commentsFrom: hoursAgo(5), winner: false, phase: "buying",
  views: 900, usualViews: 100, timesUsual: 9, latestViews: null, day1Views: null, day1Comments: null, week1Views: null, week1Comments: null,
  set: status === null ? null : {
    id: `s${id}`, status, ordering: false, expired: false, cost: null, landed: 0, ordered: 10, plantedLanded: false, commentsTotal: null, commentsReal: null,
    note: null, writerError: null, reply: null, comments: [], ...set,
  },
  ...over,
});
const winner = (id: number, views: number): Winner => ({ id, account: `w${id}`, permalink: null, contentType: null, postedAt: hoursAgo(90), views, usualViews: 100, timesUsual: views / 100 });
const states = (rows: PickedResult[], on = true) => commentVideos(rows, [], on, now).map((v) => v.state);

describe("commentVideos", () => {
  it("gives each set its next step", () => {
    expect(states([pick(1, "drafted")])).toEqual(["review"]);
    expect(states([pick(1, "failed")])).toEqual(["failed"]);
    expect(states([pick(1, "writing")])).toEqual(["writing"]);
    expect(states([pick(1, null)])).toEqual(["writing"]);
    expect(states([pick(1, "approved")])).toEqual(["buying"]);
    expect(states([pick(1, "approved", {}, { ordering: true })])).toEqual(["buying"]);
    expect(states([pick(1, "ordered")])).toEqual(["bought"]);
    expect(states([pick(1, "delivered")])).toEqual(["bought"]);
  });

  it("leaves out what can no longer be bought", () => {
    const old = { postedAt: hoursAgo(25), commentsFrom: hoursAgo(25) };
    expect(states([pick(1, "skipped"), pick(2, "drafted", old), pick(3, "approved", old), pick(4, "failed", old), pick(5, null, old)])).toEqual([]);
    expect(states([pick(1, null, { phase: "test" })])).toEqual([]);
    expect(states([pick(1, null)], false)).toEqual([]);
  });

  it("keeps a bought video for the week, and an older post added by hand within its own day", () => {
    expect(states([pick(1, "delivered", { postedAt: hoursAgo(100), commentsFrom: hoursAgo(100) })])).toEqual(["bought"]);
    expect(states([pick(1, "delivered", { postedAt: hoursAgo(200), commentsFrom: hoursAgo(200) })])).toEqual([]);
    expect(states([pick(1, "drafted", { postedAt: hoursAgo(100), commentsFrom: hoursAgo(2), winner: true })])).toEqual(["review"]);
  });

  it("puts what needs a person first, then the most viewed, and lists a post once", () => {
    const out = commentVideos([pick(1, "delivered"), pick(2, "drafted", { latestViews: 3000 }), pick(3, "writing", { winner: true })], [winner(10, 2000), winner(11, 40000), winner(3, 9000)], true, now);
    expect(out.map((v) => [v.id, v.state, v.from])).toEqual([
      [2, "review", "predicted"],
      [11, "add", "winning"],
      [10, "add", "winning"],
      [3, "writing", "winning"],
      [1, "bought", "predicted"],
    ]);
    expect(out[0].views).toBe(3000);
    expect(out[0].closesAt).toBe(hoursAgo(-19));
  });
});
