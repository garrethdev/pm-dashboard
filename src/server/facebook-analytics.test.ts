import { describe, expect, it } from "vitest";
import { type Delivery, modeFor, nearestDelivery, parseFacebookLink, photoToRow, postsToLookUp, reelToRow, singleToRow, weekOf } from "./facebook-analytics";

describe("parseFacebookLink", () => {
  it("reads a share link as something to follow", () => {
    expect(parseFacebookLink("https://www.facebook.com/share/r/1FUYTPonU8/?mibextid=wwXIfr")).toEqual({
      kind: "share",
      url: "https://www.facebook.com/share/r/1FUYTPonU8/?mibextid=wwXIfr",
    });
  });
  it("reads where a share link lands as the post id", () => {
    expect(
      parseFacebookLink(
        "https://www.facebook.com/story.php?story_fbid=122115845505296536&id=61588896089516&rdid=x",
      ),
    ).toEqual({ kind: "post", id: "122115845505296536" });
  });
  it("reads a reel link as the video id", () => {
    expect(parseFacebookLink("https://www.facebook.com/reel/1613227306467864/")).toEqual({
      kind: "video",
      id: "1613227306467864",
    });
    expect(parseFacebookLink("https://m.facebook.com/reel/1613227306467864")).toEqual({
      kind: "video",
      id: "1613227306467864",
    });
  });
  it("reads a photo post's scrambled id from its link or where a share lands", () => {
    expect(parseFacebookLink("https://www.facebook.com/NASA/posts/pfbid0iFfHfK3eDq2SEjPdQkny")).toEqual({
      kind: "pfbid",
      id: "pfbid0iFfHfK3eDq2SEjPdQkny",
    });
    expect(
      parseFacebookLink("https://www.facebook.com/permalink.php?story_fbid=pfbid02AbC9xyz&id=61588896089516"),
    ).toEqual({ kind: "pfbid", id: "pfbid02AbC9xyz" });
  });
  it("refuses anything that is not a Facebook link", () => {
    expect(parseFacebookLink("https://www.instagram.com/reel/DeKX9WdIC4M/")).toBeNull();
    expect(parseFacebookLink("not a link")).toBeNull();
    expect(parseFacebookLink(null)).toBeNull();
  });
});

describe("modeFor", () => {
  it("reads in full on TikTok's engine days and lightly on its gap days", () => {
    // 13:45 UTC, when the schedule fires: Sun 10-04 ... Sat 10-10, New York.
    const at = (d: string) => modeFor(new Date(`${d}T13:45:00Z`));
    expect(["2026-10-04", "2026-10-05", "2026-10-07", "2026-10-09"].map(at)).toEqual(["full", "full", "full", "full"]);
    expect(["2026-10-06", "2026-10-08", "2026-10-10"].map(at)).toEqual(["light", "light", "light"]);
  });
});

describe("weekOf", () => {
  it("is the Monday of the week in New York", () => {
    expect(weekOf("2026-10-06T17:58:32.000Z")).toBe("2026-10-05");
    // Monday 02:00 UTC is still Sunday evening in New York.
    expect(weekOf("2026-10-05T02:00:00.000Z")).toBe("2026-09-28");
  });
});

describe("reelToRow", () => {
  it("keeps the views and drops the expiring video link", () => {
    const row = reelToRow(
      "61588896089516",
      {
        post_id: "122115845505296536",
        video_id: "1613227306467864",
        url: "https://www.facebook.com/reel/1613227306467864",
        creation_time: "2026-10-06T17:58:32.000Z",
        view_count: 13,
        description: "Dough. Oil. Stillness.",
      },
      "2026-10-07T13:00:00.000Z",
    );
    expect(row).toMatchObject({ post_id: "122115845505296536", views: 13, format: "video", week_of: "2026-10-05" });
    expect(JSON.stringify(row?.raw_payload)).not.toContain("fbcdn");
  });
  it("skips a reel with no post id", () => {
    expect(reelToRow("x", { video_id: "1" }, "2026-10-07T13:00:00.000Z")).toBeNull();
  });
});

describe("photoToRow", () => {
  const now = "2026-10-09T13:00:00.000Z";
  // Shapes as the posts list returned them on 2026-10-09.
  const carousel = {
    id: "1651314249697278",
    text: "Welcome home!",
    url: "https://www.facebook.com/NASA/posts/pfbid0iFfHfK3eDq2SEjPdQkny",
    videoDetails: {},
    images: ["https://scontent.xx.fbcdn.net/a.jpg", "https://scontent.xx.fbcdn.net/b.jpg"],
    reactionCount: 19584,
    reaction_counts: { like: 19000, love: 584 },
    commentCount: 571,
    creation_time: "2026-10-08T19:55:01.000Z",
  };
  it("keeps a carousel's likes and comments and leaves views empty, not 0", () => {
    const row = photoToRow("NASA", carousel, now);
    expect(row).toMatchObject({
      post_id: "1651314249697278",
      format: "carousel",
      views: null,
      likes: 19584,
      comments: 571,
      total_engagement: 20155,
      week_of: "2026-10-05",
    });
    expect(JSON.stringify(row?.raw_payload)).not.toContain("fbcdn");
  });
  it("calls a single photo a photo", () => {
    expect(photoToRow("NASA", { ...carousel, images: ["https://scontent.xx.fbcdn.net/a.jpg"] }, now)?.format).toBe(
      "photo",
    );
  });
  it("leaves reels to the reels list, and skips posts with no photos", () => {
    const reel = {
      ...carousel,
      url: "https://www.facebook.com/reel/3913006552173650/",
      videoDetails: { id: "3913006552173650" },
    };
    expect(photoToRow("x", reel, now)).toBeNull();
    expect(photoToRow("x", { ...carousel, images: undefined }, now)).toBeNull();
    expect(photoToRow("x", { ...carousel, id: undefined }, now)).toBeNull();
  });
});

describe("posts the reels list leaves out (2026-12-28)", () => {
  const now = Date.parse("2026-12-28T13:45:00Z");
  const reel = (id: string) => `https://www.facebook.com/reel/${id}`;
  const posted = (id: number, post_url: string | null, done_at: string): Delivery => ({ id, account_id: "174", post_url, source_id: `C-${id}`, done_at });
  const single = {
    post_id: "122144170317466645", url: reel("1217015814316987"), creation_time: "2026-12-23T02:30:19.000Z",
    view_count: 1680, like_count: 3, comment_count: 0, share_count: 0, description: "i wanted to stand beside my brother", author: { id: "61593999362554" },
  };

  it("singleToRow keeps the numbers, and refuses another account's post or one that is not a reel", () => {
    expect(singleToRow("61593999362554", single, "2026-12-28T13:45:00Z")).toMatchObject({
      post_id: single.post_id, video_id: "1217015814316987", post_url: single.url, views: 1680, likes: 3, shares: 0, total_engagement: 3, format: "video", posted_at: single.creation_time,
    });
    expect(singleToRow("61594062960876", single, "x")).toBeNull();
    expect(singleToRow("61593999362554", { ...single, author: null }, "x")).toBeNull();
    expect(singleToRow("61593999362554", { ...single, url: "https://www.facebook.com/permalink.php?story_fbid=12&id=1" }, "x")).toBeNull();
  });

  const list = [
    posted(1, reel("11"), "2026-12-24T02:30:00Z"),
    posted(2, reel("22"), "2026-12-24T04:00:00Z"),
    posted(3, reel("33"), "2026-12-25T04:00:00Z"),
    posted(4, reel("44"), "2026-12-01T04:00:00Z"),
    posted(5, null, "2026-12-25T04:00:00Z"),
    posted(6, "https://www.instagram.com/reel/abc/", "2026-12-25T04:00:00Z"),
    posted(7, "https://www.facebook.com/share/r/1ABC/", "2026-12-25T04:00:00Z"),
  ];
  const stored = [{ video_id: "22", delivery_id: 2 }, { video_id: "33", delivery_id: 3 }];
  const urls = (opts: { days: number; refresh: boolean }, rows = stored) => postsToLookUp(list, rows, new Set(["22"]), { now, ...opts }).map((t) => t.url);

  it("a light run asks only for new posts the table lacks", () => {
    expect(urls({ days: 7, refresh: false })).toEqual([reel("11"), "https://www.facebook.com/share/r/1ABC/"]);
  });
  it("a full run also reads again a new post the list dropped; a catch-up run goes further back", () => {
    expect(urls({ days: 7, refresh: true })).toEqual([reel("11"), reel("33"), "https://www.facebook.com/share/r/1ABC/"]);
    expect(urls({ days: 35, refresh: false })).toContain(reel("44"));
  });
  it("a share link already matched counts as had", () => {
    expect(urls({ days: 7, refresh: false }, [...stored, { video_id: "77", delivery_id: 7 }])).toEqual([reel("11")]);
  });
  it("a link pasted on two posts is asked for once, and goes to the one nearest its real time", () => {
    const twice = [posted(8, reel("88"), "2026-12-21T14:30:04Z"), posted(9, `${reel("88")}/?s=x`, "2026-12-22T21:16:04Z")];
    const todo = postsToLookUp(twice, [], new Set(), { now, days: 7, refresh: false });
    expect(todo).toHaveLength(1);
    expect(nearestDelivery(todo[0].deliveries, single.creation_time)?.id).toBe(9);
  });

  describe("found on the Videos tab, with no link on our list", () => {
    const at = (iso: string) => Date.parse(iso) / 1000;
    const videos = [
      { video_id: "22", created_at: at("2026-12-24T04:00:00Z") }, // in the reels list
      { video_id: "33", created_at: at("2026-12-25T04:00:00Z") }, // stored already
      { video_id: "55", created_at: at("2026-12-25T04:00:00Z") }, // new
      { video_id: "66", created_at: at("2026-12-10T04:00:00Z") }, // too old
      { video_id: null, created_at: at("2026-12-25T04:00:00Z") },
      { video_id: "77", created_at: null },
    ];
    const ask = (deliveries: Delivery[], refresh: boolean) => postsToLookUp(deliveries, stored, new Set(["22"]), { now, days: 7, refresh }, videos);

    it("asks for the new one only, tied to no Posted row, and on a full run the stored one again", () => {
      expect(ask([], false)).toEqual([{ url: reel("55"), deliveries: [], matched: false }]);
      expect(ask([], true).map((t) => t.url)).toEqual([reel("33"), reel("55")]);
      expect(nearestDelivery([], single.creation_time)).toBeNull();
    });
    it("does not ask twice for one whose link is on our list too, and keeps its Posted row", () => {
      const todo = ask([posted(10, reel("55"), "2026-12-25T04:00:00Z")], false);
      expect(todo).toHaveLength(1);
      expect(todo[0].deliveries.map((d) => d.id)).toEqual([10]);
    });
  });
});
