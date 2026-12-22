import { describe, expect, it } from "vitest";
import { parseInsights, postsToAdd, readPost, tooLateToRead } from "./comment-strategy";

describe("comment strategy first-hour check", () => {
  it("reads Instagram's insights answer, leaving missing metrics empty", () => {
    const body = { data: [{ name: "views", values: [{ value: 412 }] }, { name: "saved", values: [{ value: 3 }] }, { name: "likes", total_value: { value: 9 } }] };
    expect(parseInsights(body)).toEqual({ views: 412, reach: null, likes: 9, comments: null, shares: null, saves: 3 });
    expect(parseInsights({})).toEqual({ views: null, reach: null, likes: null, comments: null, shares: null, saves: null });
  });

  it("adds only posts from go-live and the last 6 hours", () => {
    const now = new Date("2026-12-21T18:00:00Z");
    const started = new Date("2026-12-21T13:00:00Z");
    const media = [
      { id: "a", timestamp: "2026-12-21T17:10:00+0000", permalink: "https://www.instagram.com/reel/A1/", media_type: "VIDEO", media_product_type: "REELS", caption: "hi" },
      { id: "b", timestamp: "2026-12-21T12:59:00+0000", media_type: "VIDEO" },
      { id: "c", timestamp: "2026-12-21T14:00:00+0000", media_type: "CAROUSEL_ALBUM", media_product_type: "FEED" },
    ];
    const rows = postsToAdd(media, { id: "7", username: "kathy_spd" }, started, now);
    expect(rows.map((r) => r.media_id)).toEqual(["a", "c"]);
    expect(rows[0]).toMatchObject({ account_id: "7", account_handle: "kathy_spd", media_type: "REELS", posted_at: "2026-12-21T17:10:00.000Z" });
    expect(rows[1].media_type).toBe("CAROUSEL_ALBUM");
    // an early go-live still looks back only 6 hours
    expect(postsToAdd(media, { id: "7", username: "k" }, new Date("2026-12-01T00:00:00Z"), now).map((r) => r.media_id)).toEqual(["a", "b", "c"]);
    expect(postsToAdd([{ id: "old", timestamp: "2026-12-21T11:59:00+0000" }], { id: "7", username: "k" }, new Date("2026-12-01T00:00:00Z"), now)).toEqual([]);
  });

  it("keeps a 17-digit account id exact", () => {
    const now = new Date("2026-12-21T18:00:00Z");
    const id = "28304183559203021"; // as a number this reads ...020, an account that does not exist
    const rows = postsToAdd([{ id: "a", timestamp: "2026-12-21T17:10:00+0000" }], { id, username: "k" }, new Date("2026-12-21T00:00:00Z"), now);
    expect(JSON.parse(JSON.stringify(rows))[0].account_id).toBe(id);
  });

  it("does not take a reading made long after the first hour", () => {
    expect(tooLateToRead("2026-12-21T13:00:00Z", new Date("2026-12-21T13:20:00Z"))).toBe(false);
    expect(tooLateToRead("2026-12-21T13:00:00Z", new Date("2026-12-22T08:00:00Z"))).toBe(true);
  });

  it("asks for the basic three when a post refuses the full metric list", async () => {
    const asked: string[] = [];
    const f = (async (url: string) => {
      asked.push(url.split("metric=")[1].split("&")[0]);
      if (asked.length === 1) return new Response(JSON.stringify({ error: { message: "(#100) metric[3] must be one of ..." } }), { status: 400 });
      return new Response(JSON.stringify({ data: [{ name: "views", values: [{ value: 50 }] }] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect((await readPost("m1", "t", f)).views).toBe(50);
    expect(asked).toEqual(["views,reach,likes,comments,shares,saved", "views,likes,comments"]);
  });
});
