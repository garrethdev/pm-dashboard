import { describe, expect, it } from "vitest";
import type { DeepReading, DeepTag } from "./account-deep-build";
import { buildFleetDeep, type FleetPost, type FleetWholeAudience } from "./fleet-deep-build";

const now = new Date("2026-12-28T00:00:00Z");
const P = (postId: string, extra: Partial<FleetPost> = {}): FleetPost => ({
  postId, postUrl: `https://x/${postId}`, postedAt: "2026-12-15T10:00:00Z", format: "video", caption: null, contentId: postId,
  views: 200, likes: null, comments: null, shares: null, saves: null, reach: null, skipRate: null, follows: null,
  platform: "tiktok", account: "a", accountLabel: "@a", contentType: "Story Wall", character: "Character 6", ...extra,
});
const R = (postId: string, extra: Partial<DeepReading> = {}): DeepReading => ({
  postUrl: `https://x/${postId}`, readAt: "2026-12-20T07:00:00Z", viewers: null, newFollowers: null, avgWatchS: null, watchedFullPct: null, dropOffS: null,
  retentionCurve: null, followersPct: null, newViewersPct: null, trafficSources: null, audienceAge: null, audienceCountry: null, audienceGender: null, fypRestricted: null, ...extra,
});
const T = (contentId: string, hookFamily: string): DeepTag => ({ contentId, hookFamily, hookType: null, hookText: `words of ${contentId}` });
const curve = (at3: number) => [{ s: 0, pct: 100 }, { s: 3, pct: at3 }, { s: 6, pct: 10 }];

describe("buildFleetDeep", () => {
  it("groups what was read by content type, thin rows last, and counts posts and accounts", () => {
    const posts = [P("1"), P("2"), P("3", { account: "b", accountLabel: "@b" }), P("4", { contentType: "Rules List" }), P("5"), P("6", { contentType: null })];
    const d = buildFleetDeep(posts, [T("1", "question")], [R("1", { retentionCurve: curve(40) }), R("2", { retentionCurve: curve(60) }), R("3", { retentionCurve: curve(50) }), R("4", { retentionCurve: curve(90) }), R("elsewhere", { retentionCurve: curve(1) })], [], now);
    expect([d.totalPosts, d.taggedPosts, d.readPosts, d.accountsRead]).toEqual([6, 1, 4, 2]);
    expect(d.watching?.heldPct).toBe(60);
    expect(d.watching?.byContentType.map((r) => [r.contentType, r.readPosts, r.heldPct])).toEqual([["Story Wall", 3, 50], ["Rules List", 1, 90]]);
    expect(d.asOf).toBe("2026-12-20T07:00:00.000Z");
  });

  it("marks a number as estimated once a platform that never prints it is in the slice, and works it out for that platform only", () => {
    const tt = P("1");
    const fb = P("2", { platform: "facebook", account: "9" });
    const readings = [R("1", { avgWatchS: 8, retentionCurve: curve(40) }), R("2", { retentionCurve: curve(40) })];
    expect(buildFleetDeep([tt], [], readings, [], now).estimated).toEqual({ avgWatchSec: false, watchedFullPct: false, dropOffSec: false });
    const all = buildFleetDeep([tt, fb], [], readings, [], now);
    expect(all.estimated).toEqual({ avgWatchSec: true, watchedFullPct: true, dropOffSec: true });
    const own = buildFleetDeep([fb], [], readings, [], now).watching!.avgWatchSec!;
    expect(all.watching?.avgWatchSec).toBeCloseTo((8 + own) / 2, 0);
  });

  it("averages the audience by account, with the apps' different names made one", () => {
    const whole = (platform: FleetWholeAudience["platform"], account: string, extra: Partial<FleetWholeAudience>): FleetWholeAudience => ({
      platform, account, source: "robot", readAt: "2026-12-24T00:00:00Z", timeframe: null, people: null, gender: null, age: null, country: null, gap: null, ...extra,
    });
    const d = buildFleetDeep(
      [P("1", { platform: "facebook", account: "9" })],
      [],
      [R("1", { audienceCountry: { "United States (US)": 60, Other: 40 }, audienceAge: { "35-44": 50, "55-64": 20, "65+": 10 } })],
      [whole("tiktok", "a", { country: { "United States": 80 }, age: { "35 - 44": 30, "55+": 40 }, gender: { Female: 70, Male: 30 } })],
      now,
    );
    expect(d.audienceAccounts).toBe(2);
    expect(d.audience?.country).toEqual([{ name: "United States", pct: 70 }]);
    expect(d.audience?.age).toEqual([{ name: "35-44", pct: 40 }, { name: "55+", pct: 35 }]);
    expect(d.audience?.gender).toEqual([{ name: "Women", pct: 70 }, { name: "Men", pct: 30 }]);
  });

  it("compares hooks within a content type, and across the fleet only for the shared list", () => {
    const posts = [P("1"), P("2", { contentType: "Rules List" }), P("3")];
    const d = buildFleetDeep(posts, [T("1", "talking_to"), T("2", "talking_to"), T("3", "declaration")], [], [], now);
    expect(d.hooksByContentType.map((g) => [g.contentType, g.rows.map((r) => r.family)])).toEqual([["Story Wall", ["talking to", "declaration"]], ["Rules List", ["talking to"]]]);
    expect(d.sharedHooks).toEqual([{ family: "talking to", posts: 2, contentTypes: 2, medianViews: 200, heldPct: null }]);
    expect(d.watching).toBeNull();
    expect(d.audience).toBeNull();
  });

  it("ranks hooks on 50 views or more, never the same post on both sides, and counts For You by account", () => {
    const posts = [P("1", { platform: "instagram", skipRate: 10 }), P("2", { platform: "instagram", skipRate: 60 }), P("3", { platform: "instagram", skipRate: 0, views: 4 }), P("4"), P("5")];
    const d = buildFleetDeep(posts, posts.map((p) => T(p.postId, "question")), [R("4", { fypRestricted: true }), R("5", { fypRestricted: false })], [], now);
    expect(d.best.map((p) => p.heldPct)).toEqual([90]);
    expect(d.worst.map((p) => p.heldPct)).toEqual([40]);
    expect(d.forYou).toEqual({ videosRead: 2, held: 1, byAccount: [{ account: "@a", held: 1, videosRead: 2 }] });
  });
});
