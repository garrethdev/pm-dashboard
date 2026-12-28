import { describe, expect, it } from "vitest";
import { captionKey, captionOrNull, costOf, relinkPatch, curveOrNull, failedSummary, splitCrosspost, intOrNull, missingFromPool, namedPctOrNull, numOrNull, parseRunRequest, parseScreenLinks, phoneZoneHours, pickDelivery, pickPost, pickPostByTime, problemKey, promptFor, screenClock, rateSignalsOrNull, screensKey, storagePath, toRow } from "./screen-readings";

const group = { platform: "instagram" as const, account: "trina_triumphs", postUrl: "https://www.instagram.com/p/x/", format: "carousel" };

describe("numOrNull / intOrNull", () => {
  it("reads numbers, with or without % and commas", () => {
    expect(numOrNull(57)).toBe(57);
    expect(numOrNull("57.0%")).toBe(57);
    expect(numOrNull("1,234")).toBe(1234);
    expect(intOrNull(10)).toBe(10);
  });
  it("keeps empty empty: dashes, words and blanks are null, not 0", () => {
    expect(numOrNull("--")).toBeNull();
    expect(numOrNull("")).toBeNull();
    expect(numOrNull(null)).toBeNull();
    expect(numOrNull(undefined)).toBeNull();
    expect(numOrNull("not enough data")).toBeNull();
    expect(numOrNull(NaN)).toBeNull();
  });
  it("does not store a fraction as a count", () => {
    expect(intOrNull(4.7)).toBeNull();
    expect(intOrNull("4.7")).toBeNull();
  });
});

describe("namedPctOrNull", () => {
  it("turns the AI's list into a name → percent object, in order", () => {
    expect(namedPctOrNull([{ name: "Reels tab", pct: 71.9 }, { name: " Explore ", pct: 18.2 }])).toEqual({ "Reels tab": 71.9, Explore: 18.2 });
  });
  it("is null when the screen hid the list", () => {
    expect(namedPctOrNull(null)).toBeNull();
    expect(namedPctOrNull([])).toBeNull();
    expect(namedPctOrNull([{ name: "-", pct: "-%" }])).toBeNull();
  });
});

describe("curveOrNull", () => {
  it("keeps the points in time order", () => {
    expect(curveOrNull([{ s: 8, pct: 40 }, { s: 0, pct: 100 }, { s: 1, pct: 70 }])).toEqual([
      { s: 0, pct: 100 }, { s: 1, pct: 70 }, { s: 8, pct: 40 },
    ]);
  });
  it("needs at least two readable points to be a curve", () => {
    expect(curveOrNull([{ s: 0, pct: 100 }])).toBeNull();
    expect(curveOrNull([{ s: 0, pct: 100 }, { s: "x", pct: 50 }])).toBeNull();
    expect(curveOrNull(null)).toBeNull();
  });
});

describe("rateSignalsOrNull", () => {
  it("keeps the Lower / Typical / Higher label and drops anything else", () => {
    expect(rateSignalsOrNull([
      { name: "Skip rate", pct: 57, vs_typical: "lower" },
      { name: "Like rate", pct: 2.6, vs_typical: "much higher" },
    ])).toEqual({ "Skip rate": { pct: 57, vs_typical: "lower" }, "Like rate": { pct: 2.6, vs_typical: null } });
  });
});

describe("toRow", () => {
  it("fills every number from the form and keeps empties empty", () => {
    const row = toRow(
      {
        views: 619, views_instagram: 53, views_facebook: 566, viewers: 19, likes: 0, comments: 2,
        profile_visits: 2, new_followers: 0, avg_watch_s: null, skip_rate_pct: "--",
        traffic_sources: [{ name: "Feed", pct: 54.7 }, { name: "Stories", pct: 35.8 }],
        followers_pct: 96.2, fyp_restricted: null, notes: "  ",
      },
      group,
      ["a.jpeg", "b.jpeg"],
    );
    expect(row.views).toBe(619);
    expect(row.views_facebook).toBe(566);
    expect(row.likes).toBe(0);
    expect(row.avg_watch_s).toBeNull();
    expect(row.skip_rate_pct).toBeNull();
    expect(row.shares).toBeNull();
    expect(row.traffic_sources).toEqual({ Feed: 54.7, Stories: 35.8 });
    expect(row.fyp_restricted).toBeNull();
    expect(row.notes).toBeNull();
    expect(row.screenshots).toEqual(["a.jpeg", "b.jpeg"]);
    expect(row.read_by).toBe("manual");
  });
  it("lets what the person knows about the post win over what the AI read", () => {
    const row = toRow({ format: "video" }, group, []);
    expect(row.format).toBe("carousel");
    expect(row.post_url).toBe("https://www.instagram.com/p/x/");
    expect(toRow({ format: "video" }, { platform: "tiktok", account: "a" }, []).format).toBe("video");
    expect(toRow({ format: "story" }, { platform: "tiktok", account: "a" }, []).format).toBeNull();
  });
  it("survives a reply that is not a form at all", () => {
    const row = toRow("nonsense", group, []);
    expect(row.views).toBeNull();
    expect(row.raw).toBe("nonsense");
  });
  it("records the For You banner as a plain yes or no", () => {
    expect(toRow({ fyp_restricted: true }, { platform: "tiktok", account: "a" }, []).fyp_restricted).toBe(true);
    expect(toRow({ fyp_restricted: "yes" }, { platform: "tiktok", account: "a" }, []).fyp_restricted).toBeNull();
  });
});

describe("costOf", () => {
  it("prices the models we try and refuses to guess for others", () => {
    expect(costOf("anthropic/claude-opus-5.5", 1_000_000, 0)).toBe(4);
    expect(costOf("anthropic/claude-haiku-5.5", 10_000, 1_000)).toBe(0.0015);
    expect(costOf("some-other-model", 1, 1)).toBeNull();
  });
});

describe("promptFor / storagePath", () => {
  it("tells each platform's screens apart and always states the empty-is-not-0 rule", () => {
    for (const p of ["tiktok", "instagram", "facebook"] as const) expect(promptFor(p)).toContain("Empty is not 0");
    expect(promptFor("tiktok")).toContain("Inspiration");
    expect(promptFor("facebook")).toContain("Post details");
  });
  it("files screenshots under platform, account and day, numbered in order", () => {
    expect(storagePath({ platform: "tiktok", account: "glow.with.becky" }, new Date("2026-10-23T12:00:00Z"), 0, "WhatsApp Image 2026-10-23 at 3.32.04 AM.jpeg"))
      .toBe("tiktok/glow.with.becky/2026-10-23/01-WhatsApp_Image_2026-10-23_at_3.32.04_AM.jpeg");
  });
});

describe("splitCrosspost", () => {
  // "Your breath can come back", fourth short test (2026-11-02): the screen
  // said 583 views and 6 likes; Instagram's API 215 and 3, the Facebook twin 368 and 3.
  const ig = { platform: "instagram" as const, account: "hey.imani.vaughn", postUrl: "https://www.instagram.com/reel/x/", format: "video" };
  const screen = (crossposted: boolean | null) => toRow({ views: 583, viewers: 197, likes: 6, comments: 0, shares: 0, saves: 0, crossposted_to_facebook: crossposted }, ig, []);
  const twin = { views: 368, likes: 3, comments: 0, shares: 0, saves: 0 };

  it("keeps Instagram's part and moves Facebook's views to views_facebook", () => {
    const row = splitCrosspost(screen(true), twin);
    expect(row.views).toBe(215);
    expect(row.views_instagram).toBe(215);
    expect(row.views_facebook).toBe(368);
    expect(row.likes).toBe(3);
    expect(row.viewers).toBe(197); // Instagram's alone already
    expect(row.notes).toContain("583 views and 6 likes");
  });
  it("keeps a 0 as 0 even when Facebook does not give that count", () => {
    const row = splitCrosspost(screen(true), { ...twin, shares: null, saves: null });
    expect(row.shares).toBe(0);
    expect(row.saves).toBe(0);
  });
  it("clears the combined counts when the Facebook post is not found", () => {
    const row = splitCrosspost(screen(true), null);
    expect(row.views).toBeNull();
    expect(row.likes).toBeNull();
    expect(row.viewers).toBe(197);
  });
  it("leaves a post that was not crossposted, and other platforms, as read", () => {
    expect(splitCrosspost(screen(false), twin).views).toBe(583);
    expect(splitCrosspost(screen(null), twin).views).toBe(583);
    const fb = toRow({ views: 506, likes: 4, crossposted_to_facebook: true }, { ...ig, platform: "facebook" }, []);
    expect(splitCrosspost(fb, twin).views).toBe(506);
  });
  it("is empty, not 0 or below, when the twin's newer count passed the screen's total", () => {
    const row = splitCrosspost(toRow({ views: 150, likes: 1, crossposted_to_facebook: true }, ig, []), { ...twin, views: 160, likes: 2 });
    expect(row.views).toBeNull();
    expect(row.likes).toBeNull();
    expect(row.views_facebook).toBe(160);
  });
});

describe("captionOrNull", () => {
  it("drops the buttons Facebook's page puts where a caption would be", () => {
    expect(captionOrNull("Open get more bottomsheet menu")).toBeNull();
    expect(captionOrNull("See post")).toBeNull();
    expect(captionOrNull("  ")).toBeNull();
    expect(captionOrNull(null)).toBeNull();
  });
  it("keeps a real caption", () => {
    expect(captionOrNull(" No ink, just needles 🪡 ")).toBe("No ink, just needles 🪡");
  });
});

describe("failedSummary", () => {
  const post = (reading: number | null, problem: string | null) => ({ platform: "tiktok" as const, account: "glow.with.becky", caption: null, matched: null, reading, screens: 6, problem });
  it("is null when nothing failed, even with a robot-reported problem row", () => {
    expect(failedSummary({ failed: 0, posts: [post(97, null), post(98, "post not opened")] })).toBeNull();
  });
  it("names how many failed and the first reason (2026-11-02: the database timed out)", () => {
    const text = failedSummary({ failed: 2, posts: [post(97, null), post(null, "connection timed out"), post(null, "screenshot missing")] });
    expect(text).toContain("2 of 3 post(s)");
    expect(text).toContain("First problem: connection timed out");
  });
});

describe("screensKey", () => {
  const shots = ["instagram/hey.imani.vaughn/2026-10-27/01-overview.png", "instagram/hey.imani.vaughn/2026-10-27/02-engagement.png"];
  it("gives the same send the same key, so a resend stores no second row", () => {
    expect(screensKey("instagram", "hey.imani.vaughn", shots)).toBe(screensKey("instagram", "hey.imani.vaughn", [...shots]));
  });
  it("tells different screenshots, order and accounts apart", () => {
    const key = screensKey("instagram", "hey.imani.vaughn", shots);
    expect(screensKey("instagram", "hey.imani.vaughn", [shots[0]])).not.toBe(key);
    expect(screensKey("instagram", "hey.imani.vaughn", [shots[1], shots[0]])).not.toBe(key);
    expect(screensKey("facebook", "Imani Vaughn", shots)).not.toBe(key);
  });
  it("is null with no screenshots", () => {
    expect(screensKey("tiktok", "glow.with.becky", [])).toBeNull();
  });
});

describe("problemKey", () => {
  const post = { platform: "tiktok" as const, account: "glow.with.becky", problem: 'the way into the analytics ("•••", then "Analytics") is not on screen', caption: null, posted_at_text: null };
  const sent = new Date("2026-11-03T05:44:04Z");
  it("gives the same hand-off sent again the same key (fifth short test: one problem stored four times)", () => {
    expect(problemKey(post, 0, sent)).toBe(problemKey({ ...post }, 0, new Date("2026-11-03T05:44:51Z")));
  });
  it("keeps two problem posts of one hand-off apart, and another day's sitting", () => {
    const key = problemKey(post, 0, sent);
    expect(problemKey(post, 1, sent)).not.toBe(key);
    expect(problemKey(post, 0, new Date("2026-11-04T05:44:04Z"))).not.toBe(key);
    expect(problemKey({ ...post, account: "alicia_glow3" }, 0, sent)).not.toBe(key);
    expect(problemKey({ ...post, problem: "the newest post did not open" }, 0, sent)).not.toBe(key);
  });
  it("is null for a post with no problem", () => {
    expect(problemKey({ ...post, problem: null }, 0, sent)).toBeNull();
  });
});

describe("parseRunRequest", () => {
  it("accepts the robot's shape and fills the defaults", () => {
    const r = parseRunRequest({ posts: [{ platform: "tiktok", account: "a", caption: " hi ", screenshots: ["x.png", " y.png "] }] });
    expect(r.read_by).toBe("robot");
    expect(r.posts[0]).toEqual({ platform: "tiktok", account: "a", caption: "hi", posted_at_text: null, post_url: null, screenshots: ["x.png", "y.png"], problem: null });
  });
  it("takes a post with a problem and no screenshots, but not one with neither", () => {
    expect(parseRunRequest({ posts: [{ platform: "facebook", account: "a", problem: "no View insights button" }] }).posts[0].problem).toBe("no View insights button");
    expect(() => parseRunRequest({ posts: [{ platform: "facebook", account: "a" }] })).toThrow(/no screenshots and no problem/);
  });
  it("refuses what it cannot read, with a plain reason", () => {
    expect(() => parseRunRequest(null)).toThrow(/JSON object/);
    expect(() => parseRunRequest({ posts: [] })).toThrow(/non-empty/);
    expect(() => parseRunRequest({ posts: [{ platform: "youtube", account: "a", screenshots: ["x"] }] })).toThrow(/platform/);
    expect(() => parseRunRequest({ read_by: "cron", posts: [{ platform: "tiktok", account: "a", screenshots: ["x"] }] })).toThrow(/read_by/);
  });
});

describe("captionKey / pickPost", () => {
  const posts = [
    { post_id: "1", post_url: "u1", posted_at: "2026-10-16T18:43:40Z", caption_snippet: "The experiment was designed around going without. There was", format: "video" },
    { post_id: "2", post_url: "u2", posted_at: "2026-10-14T18:05:31Z", caption_snippet: "", format: "video" },
    { post_id: "3", post_url: "u3", posted_at: "2026-10-18T19:05:41Z", caption_snippet: "The girl in slide one had no idea what was coming.", format: "carousel" },
    { post_id: "4", post_url: "u4", posted_at: "2026-10-11T19:05:41Z", caption_snippet: "The girl in slide one had no idea what was coming.", format: "carousel" },
  ];
  it("is blind to case, punctuation and emoji", () => {
    expect(captionKey("The 10pm SNACK-raid… 🍪 is not weak")).toBe("the 10pm snack raid is not weak");
  });
  it("matches on the caption's start, either side cut short", () => {
    expect(pickPost(posts, "The experiment was designed around going without.")?.post_id).toBe("1");
    expect(pickPost(posts, "The experiment was designed around going without. There was a cauldron and more words")?.post_id).toBe("1");
  });
  it("uses the date on the screen to tell twins apart, else takes the newest", () => {
    expect(pickPost(posts, "The girl in slide one", "Oct 11, 2026, 3:05 PM")?.post_id).toBe("4");
    expect(pickPost(posts, "The girl in slide one")?.post_id).toBe("3");
  });
  it("gives nothing for no caption, an empty stored caption, or no match", () => {
    expect(pickPost(posts, "")).toBeNull();
    expect(pickPost(posts, "Something else entirely")).toBeNull();
    expect(pickPost(posts, "The")).toBeNull();
  });
  it("with no caption, matches TikTok's \"Posted on\" by the minute, whatever the phone's time zone (phone 1: Phoenix)", () => {
    expect(screenClock("Posted on Oct 16, 2026, 11:43 AM")).toBe(Date.UTC(2026, 9, 16, 11, 43));
    expect(screenClock("Oct 16, 2026, 12:05 AM")).toBe(Date.UTC(2026, 9, 16, 0, 5));
    expect(screenClock("Oct 16, 11:43 AM")).toBeNull();
    // Stored 18:43:40 UTC, shown 11:43 AM in Phoenix.
    expect(pickPost(posts, null, "Posted on Oct 16, 2026, 11:43 AM")?.post_id).toBe("1");
    // The same post on a phone set to Manila (UTC+8): 2:43 AM the next day.
    expect(pickPost(posts, null, "Posted on Oct 17, 2026, 2:43 AM")?.post_id).toBe("1");
    // A caption that matches nothing falls back to the time too.
    expect(pickPost(posts, "Thr experlment", "Posted on Oct 16, 2026, 11:43 AM")?.post_id).toBe("1");
    // A minute nobody posted in, or no time at all: nothing.
    expect(pickPost(posts, null, "Posted on Oct 16, 2026, 11:44 AM")).toBeNull();
    expect(pickPost(posts, null, null)).toBeNull();
  });
  it("gives nothing when two posts fit the time on the screen", () => {
    const twins = [
      { post_id: "a", post_url: null, posted_at: "2026-10-16T18:43:10Z", caption_snippet: "One", format: "video" },
      { post_id: "b", post_url: null, posted_at: "2026-10-16T19:43:20Z", caption_snippet: "Two", format: "video" },
    ];
    expect(pickPostByTime(twins, "Posted on Oct 16, 2026, 11:43 AM")).toBeNull();
    expect(pickPostByTime(twins.slice(0, 1), "Posted on Oct 16, 2026, 11:43 AM")?.post_id).toBe("a");
  });
  it("Facebook's \"Post details\" prints no year (second short test, 2026-10-29): the year from when it was read", () => {
    const now = Date.UTC(2026, 9, 29, 15, 31);
    expect(screenClock("Oct 29, 10:00 AM", now)).toBe(Date.UTC(2026, 9, 29, 10, 0));
    // In early January, a December date is last year's.
    expect(screenClock("Dec 30, 9:00 PM", Date.UTC(2027, 0, 2, 12, 0))).toBe(Date.UTC(2026, 11, 30, 21, 0));
    // Stored 17:00:09 UTC, shown 10:00 AM in Phoenix; the "See post" read as its caption matches nothing.
    const fb = [
      { post_id: "fb1", post_url: null, posted_at: "2026-10-29T17:00:09Z", caption_snippet: "720 million, then nothing", format: "video" },
      { post_id: "fb2", post_url: null, posted_at: "2026-10-29T13:00:11Z", caption_snippet: "Another one", format: "video" },
    ];
    // Posts on the hour: 10:00 AM alone fits fb1 in Phoenix and fb2 in another zone.
    expect(pickPostByTime(fb, "Oct 29, 10:00 AM", now)).toBeNull();
    // The account's times together give one zone (Phoenix, 7 hours behind), and then each its post.
    const zone = phoneZoneHours(fb, ["Oct 29, 10:00 AM", "Oct 29, 6:00 AM"], now);
    expect(zone).toBe(7);
    expect(pickPostByTime(fb, "Oct 29, 10:00 AM", now, zone)?.post_id).toBe("fb1");
    expect(pickPost(fb, "See post", "Oct 29, 6:00 AM", zone)?.post_id).toBe("fb2");
  });
  it("phoneZoneHours: nothing when a single time is all there is, or two zones fit as well", () => {
    const now = Date.UTC(2026, 9, 29, 15, 31);
    const fb = [
      { post_id: "a", post_url: null, posted_at: "2026-10-29T17:00:09Z", caption_snippet: null, format: "video" },
      { post_id: "b", post_url: null, posted_at: "2026-10-29T13:00:11Z", caption_snippet: null, format: "video" },
    ];
    expect(phoneZoneHours(fb, ["Oct 29, 10:00 AM"], now)).toBeNull();
    // 1:00 PM and 5:00 PM shown: UTC+0 gives 2 matches (13:00, 17:00), so does nothing else.
    expect(phoneZoneHours(fb, ["Oct 29, 1:00 PM", "Oct 29, 5:00 PM"], now)).toBe(0);
    // 10:00 AM and 11:00 AM, four hours apart in no zone: each zone fits one at most.
    expect(phoneZoneHours(fb, ["Oct 29, 10:00 AM", "Oct 29, 11:00 AM"], now)).toBeNull();
  });
});

describe("parseScreenLinks", () => {
  it("accepts the robot's paths and defaults the type", () => {
    const r = parseScreenLinks({ screens: [{ path: "tiktok/glow.with.becky/2026-10-24/01-overview.jpeg" }, { path: "facebook/Imani_Vaughn/2026-10-24/12-page.png", type: "image/png" }] });
    expect(r).toEqual([
      { path: "tiktok/glow.with.becky/2026-10-24/01-overview.jpeg", type: "image/jpeg" },
      { path: "facebook/Imani_Vaughn/2026-10-24/12-page.png", type: "image/png" },
    ]);
  });
  it("signs nothing outside a post's own folder", () => {
    expect(() => parseScreenLinks({ screens: [{ path: "../phone-sessions/x.jpeg" }] })).toThrow(/must look like/);
    expect(() => parseScreenLinks({ screens: [{ path: "youtube/a/2026-10-24/01-x.jpeg" }] })).toThrow(/must look like/);
    expect(() => parseScreenLinks({ screens: [{ path: "tiktok/a/2026-10-24/01-x.gif" }] })).toThrow(/must look like/);
    expect(() => parseScreenLinks({ screens: [{ path: "tiktok/a/2026-10-24/01-x.jpeg", type: "image/gif" }] })).toThrow(/type/);
  });
  it("refuses an empty list, a repeated path, and too many at once", () => {
    expect(() => parseScreenLinks({ screens: [] })).toThrow(/at least one/);
    const p = { path: "tiktok/a/2026-10-24/01-x.jpeg" };
    expect(() => parseScreenLinks({ screens: [p, p] })).toThrow(/twice/);
    expect(() => parseScreenLinks({ screens: Array.from({ length: 201 }, (_, i) => ({ path: `tiktok/a/2026-10-24/${String(i).padStart(3, "0")}-x.jpeg` })) })).toThrow(/at most 200/);
  });
});

describe("relinkPatch", () => {
  const post = { post_id: "p1", post_url: "https://www.instagram.com/reel/p1/", posted_at: "2026-11-03T14:55:00Z", caption_snippet: "Sold in Italy since the 1950s", format: "video", carousel_id: "CAS-081" };
  const reading = {
    id: 121, platform: "instagram" as const, account: "hey.imani.vaughn", post_id: null, post_url: null, posted_at: null, format: "video",
    caption_snippet: "Sold in Italy since the 1950s. Then Korea rebranded it.", views: null,
    notes: "Viewers shows '--'. no matching post in the performance table",
    raw: { views: 178, likes: 0, comments: 0, shares: 0, saves: 0, notes: "Viewers shows '--'.", crossposted_to_facebook: true },
  };
  const twin = { views: 4, likes: 0, comments: 0, shares: 0, saves: 0 };

  it("links a reading whose post has arrived, and drops the no-match remark", () => {
    const patch = relinkPatch({ ...reading, raw: { ...reading.raw, crossposted_to_facebook: false } }, reading.account, post, null);
    expect(patch).toEqual({ post_id: "p1", post_url: post.post_url, posted_at: post.posted_at, notes: "Viewers shows '--'." });
  });
  it("splits a crossposted reel's numbers once the Facebook twin is known", () => {
    const patch = relinkPatch(reading, reading.account, post, twin);
    expect(patch).toMatchObject({ post_id: "p1", views: 174, views_instagram: 174, views_facebook: 4, likes: 0 });
    expect(patch?.notes).toContain("stored is Instagram's part");
    expect(patch?.notes).not.toContain("no matching post");
  });
  it("leaves the numbers empty while the twin is still unknown", () => {
    const patch = relinkPatch(reading, reading.account, post, null);
    expect(patch?.views).toBeUndefined();
    expect(patch?.post_id).toBe("p1");
  });
  it("files a Facebook reading under the page's number and clears a button caption", () => {
    const fb = { ...reading, id: 125, platform: "facebook" as const, account: "Imani Vaughn", post_id: "f1", post_url: "u", caption_snippet: "Compare post insights", notes: null, raw: { views: 187 } };
    expect(relinkPatch(fb, "61588896089516", null, null)).toEqual({ account: "61588896089516", caption_snippet: null });
  });
  it("gives an unlinked Facebook reading its post's caption when it links", () => {
    const fb = { ...reading, id: 124, platform: "facebook" as const, account: "61588896089516", caption_snippet: "Compare post insights", notes: null, raw: { views: 6 } };
    expect(relinkPatch(fb, fb.account, post, null)).toMatchObject({ post_id: "p1", caption_snippet: post.caption_snippet });
  });
  it("changes nothing when there is nothing new", () => {
    const done = { ...reading, post_id: "p1", post_url: "u", views: 174, notes: "x", raw: { views: 178 } };
    expect(relinkPatch(done, done.account, null, twin)).toBeNull();
  });
});

describe("captionOrNull: Facebook's buttons", () => {
  it("drops 'Compare post insights' (sixth short test)", () => {
    expect(captionOrNull("Compare post insights")).toBeNull();
    expect(captionOrNull("FBBloksScreenQueryView")).toBeNull();
  });

  it("drops the app's own name, 'Facebook' (first full run, 2026-11-05), but keeps a caption that mentions it", () => {
    expect(captionOrNull("Facebook")).toBeNull();
    // Instagram's name for the repost count (24 December).
    expect(captionOrNull("Repost number is 4")).toBeNull();
    expect(captionOrNull(" facebook ")).toBeNull();
    expect(captionOrNull("Why I left Facebook")).toBe("Why I left Facebook");
  });
});

describe("Facebook posts the daily fetch missed (24 December)", () => {
  // Imani Vaughn's phone shows Phoenix time (UTC-7).
  const now = Date.parse("2026-12-24T17:53:00Z");
  const reel = (id: string) => `https://www.facebook.com/reel/${id}`;
  const fetched = { post_id: "122122032441296536", post_url: reel("1830820198213830"), posted_at: "2026-12-24T04:00:12Z", caption_snippet: null, format: "video" };
  const deliveries = [
    { post_url: reel("1830820198213830"), done_at: "2026-12-24T04:00:04Z" },
    { post_url: reel("1933231254508984"), done_at: "2026-12-24T02:30:04Z" },
    { post_url: `${reel("4201639186808006")}/?s=fb_shorts_profile&stack_idx=0`, done_at: "2026-12-20T18:29:35Z" },
  ];
  const missing = missingFromPool([fetched], deliveries);

  it("only the posts the performance table lacks, with a plain link", () => {
    expect(missing.map((d) => d.post_url)).toEqual([reel("1933231254508984"), reel("4201639186808006")]);
  });
  it("matches one marked done in the very minute, or by hand a few minutes later", () => {
    expect(pickDelivery(missing, "Dec 23, 7:30 PM", 7, now)).toMatchObject({ post_id: null, post_url: reel("1933231254508984"), posted_at: "2026-12-24T02:30:00.000Z" });
    expect(pickDelivery(missing, "Dec 20, 11:22 AM", 7, now)?.post_url).toBe(reel("4201639186808006"));
  });
  it("matches nothing without the phone's time zone, too long after, or before the post went up", () => {
    expect(pickDelivery(missing, "Dec 23, 7:30 PM", null, now)).toBeNull();
    expect(pickDelivery(missing, "Dec 20, 11:00 AM", 7, now)).toBeNull();
    expect(pickDelivery(missing, "Dec 20, 11:35 AM", 7, now)).toBeNull();
  });
  it("matches nothing when two posts fit, one of them with no link, or a link was given to two posts", () => {
    expect(pickDelivery([...missing, { post_url: null, done_at: "2026-12-24T02:30:09Z" }], "Dec 23, 7:30 PM", 7, now)).toBeNull();
    const twice = missingFromPool([], [{ post_url: reel("12"), done_at: "2026-12-21T14:30:04Z" }, { post_url: reel("12"), done_at: "2026-12-22T21:16:04Z" }]);
    expect(pickDelivery(twice, "Dec 21, 7:30 AM", 7, now)).toBeNull();
  });

  const stored = { id: 220, platform: "facebook" as const, account: "61588896089516", post_id: null, post_url: null, posted_at: null, format: null, caption_snippet: "More options", views: 5, notes: "no matching post in the performance table", raw: {} };
  it("links the reading, once; a second look changes nothing until the fetch has the post", () => {
    const match = pickDelivery(missing, "Dec 23, 7:30 PM", 7, now)!;
    const patch = relinkPatch(stored, stored.account, match, null);
    expect(patch).toEqual({ post_url: match.post_url, posted_at: match.posted_at, format: "video", caption_snippet: null, notes: null });
    const linked = { ...stored, ...patch, posted_at: "2026-12-24T02:30:00+00:00" };
    expect(relinkPatch(linked, stored.account, match, null)).toBeNull();
    const found = { ...match, post_id: "999", posted_at: "2026-12-24T02:30:12Z" };
    expect(relinkPatch(linked, stored.account, found, null)).toEqual({ post_id: "999", posted_at: found.posted_at });
  });
  it("puts the post's caption where 'More options' was on a reading already linked", () => {
    const post = { ...fetched, caption_snippet: "we walked the rest of the way without talking" };
    expect(relinkPatch({ ...stored, post_id: fetched.post_id, post_url: fetched.post_url, posted_at: fetched.posted_at, notes: null }, stored.account, post, null)).toEqual({ caption_snippet: post.caption_snippet });
  });
});
