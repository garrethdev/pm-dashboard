import { describe, expect, it } from "vitest";
import { bucketKey, totalReach, weightedSkipRate, withReadFollows } from "./account-analytics";

const row = (views: number | null, skip_rate: number | string | null, reach: number | null = null) => ({
  post_id: "p",
  post_url: "",
  posted_at: "2026-10-08T00:00:00Z",
  caption_snippet: null,
  views,
  likes: 0,
  comments: 0,
  total_engagement: 0,
  ingested_at: null,
  skip_rate,
  reach,
});

describe("weightedSkipRate", () => {
  it("weights each post by its views, so one viewer cannot swing the account", () => {
    // 113 views at 51.5% and 1 view at 100%: a plain average says 75.8%.
    expect(weightedSkipRate([row(113, 51.5), row(1, 100)])).toBe(51.9);
  });
  it("reads the number PostgREST may send as text", () => {
    expect(weightedSkipRate([row(10, "40")])).toBe(40);
  });
  it("is empty, not 0, when no post has a skip rate (carousels, other platforms)", () => {
    expect(weightedSkipRate([row(50, null)])).toBeNull();
    expect(weightedSkipRate([row(0, 0)])).toBeNull();
  });
});

describe("totalReach", () => {
  it("adds up the posts that have reach and is empty when none does", () => {
    expect(totalReach([row(5, null, 4), row(3, null, 3), row(1, null, null)])).toBe(7);
    expect(totalReach([row(5, null)])).toBeNull();
  });
});

describe("bucketKey", () => {
  it("puts a post on its New York day, not its UTC day", () => {
    // 9:30pm New York on Dec 6 is already Dec 7 in UTC.
    expect(bucketKey("2026-12-07T02:30:00Z", "day")).toBe("2026-12-06");
    expect(bucketKey("2026-12-07T05:30:00Z", "day")).toBe("2026-12-07");
    // Summer: 8:30pm New York on Jul 4.
    expect(bucketKey("2026-07-05T00:30:00Z", "day")).toBe("2026-07-04");
  });

  it("starts a week on the New York Monday", () => {
    // Sunday Dec 6, 9:30pm New York (Monday Dec 7 in UTC) belongs to the week of Nov 30.
    expect(bucketKey("2026-12-07T02:30:00Z", "week")).toBe("2026-11-30");
    expect(bucketKey("2026-12-07T15:00:00Z", "week")).toBe("2026-12-07");
  });
});

describe("withReadFollows", () => {
  it("fills a Reel's follows from its newest reading, keeps the API's own, and leaves an unread post empty", () => {
    const rows = [{ post_url: "a", follows: null }, { post_url: "b", follows: 4 }, { post_url: "c", follows: null }];
    const readings = [{ post_url: "a", new_followers: 11 }, { post_url: "a", new_followers: 2 }, { post_url: "b", new_followers: 9 }, { post_url: null, new_followers: 5 }];
    expect(withReadFollows(rows, readings).map((r) => r.follows)).toEqual([11, 4, null]);
  });
});
