import { describe, expect, it } from "vitest";
import { handlesInPost, newestWeeklyPost, postedAtFromId, tiktokIdOf } from "./handler-picks";

// The weekly post of 2026-11-27 (@handlerai_), as ScrapeCreators returned it.
const WEEKLY = `these are the best viral slideshow hooks i saved this week 👀

find these viral outliers on Handler, dupe the winning formats, and remix them for your app 🔥

lexsanchezgallo -> 3.4m views -> outlier score 1607x -> pull score 5/5
thursdaydating -> 3.1m views -> outlier score 3713x -> pull score 5/5
krissy.single.era -> 250k views -> outlier score 53x -> pull score 5/5
https://t.co/mlsLKDDRLw -> 1.6m views -> outlier score 1643x -> pull score 3/5

4 slideshows. 8.3m+ combined views.`;

describe("the weekly X post", () => {
  it("reads the named accounts and leaves the link line out", () => {
    expect(handlesInPost(WEEKLY)).toEqual([
      { handle: "lexsanchezgallo", views: "3.4m" },
      { handle: "thursdaydating", views: "3.1m" },
      { handle: "krissy.single.era", views: "250k" },
    ]);
  });
  it("reads the arrows X sends as &gt;", () => {
    expect(handlesInPost("lexsanchezgallo -&gt; 3.4m views -&gt; outlier")).toEqual([{ handle: "lexsanchezgallo", views: "3.4m" }]);
  });
  it("takes the newest post by Handler or its founder from the last ten days", () => {
    const post = (who: string, at: string, text: string, id: string) => ({ rest_id: id, core: { user_results: { result: { core: { screen_name: who } } } }, legacy: { created_at: at, full_text: text } });
    const now = Date.parse("2026-12-02T12:00:00Z");
    const found = newestWeeklyPost(
      [
        post("handlerai_", "Fri Nov 20 07:31:00 +0000 2026", "old -> 1m views", "1"),
        post("someoneelse", "Fri Nov 27 07:31:00 +0000 2026", "copycat -> 1m views", "2"),
        post("handlerai_", "Fri Nov 27 07:31:00 +0000 2026", WEEKLY, "3"),
        post("handlerai_", "Fri Nov 13 07:31:00 +0000 2026", "tooold -> 1m views", "4"),
      ],
      now,
    );
    expect(found?.url).toBe("https://x.com/handlerai_/status/3");
    expect(found?.handles.map((h) => h.handle)).toEqual(["lexsanchezgallo", "thursdaydating", "krissy.single.era"]);
  });
});

describe("TikTok links", () => {
  it("reads the post id from video and photo links", () => {
    expect(tiktokIdOf("https://www.tiktok.com/@annaszerocontact/video/7706007984454798606")).toBe("7706007984454798606");
    expect(tiktokIdOf("https://www.tiktok.com/@krissy.single.era/photo/7697023043541011743?lang=en")).toBe("7697023043541011743");
    expect(tiktokIdOf("https://x.com/a/status/1")).toBeNull();
  });
  it("reads the post time out of the id", () => {
    expect(postedAtFromId("7706007984454798606")?.slice(0, 7)).toBe("2026-11");
    expect(postedAtFromId("12")).toBeNull();
  });
});
