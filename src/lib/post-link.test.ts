/** postLinkKey: one key per post however its link was copied (Comment Generator search, 2026-12-02). */
import { postLinkKey, looksLikeLink } from "@/lib/post-link";
import { expect, it } from "vitest";
it("gives every copy of a post link the same key", () => {
  const ig = ["https://www.instagram.com/reel/DgN17Mfy32A/", "https://instagram.com/p/DgN17Mfy32A?igsh=abc", "instagram.com/trina_triumphs/reel/DgN17Mfy32A/?utm_source=ig_web_copy_link", "https://www.instagram.com/reels/DgN17Mfy32A"];
  expect(new Set(ig.map(postLinkKey))).toEqual(new Set(["ig:DgN17Mfy32A"]));
  const tt = ["https://www.tiktok.com/@kathy.spd/video/7711839825350970637", "https://m.tiktok.com/@kathy.spd/video/7711839825350970637?is_from_webapp=1&sender_device=pc"];
  expect(new Set(tt.map(postLinkKey))).toEqual(new Set(["tt:7711839825350970637"]));
  expect(postLinkKey("https://www.facebook.com/reel/1234567890123456/?mibextid=x")).toBe("fb:1234567890123456");
  expect(postLinkKey("https://www.facebook.com/61595471606104/posts/122123456789012345")).toBe("fb:122123456789012345");
  expect(postLinkKey("https://www.facebook.com/watch/?v=987654321012345")).toBe("fb:987654321012345");
  expect(looksLikeLink("https://www.instagram.com/reel/x")).toBe(true);
  expect(looksLikeLink("instagram.com/reel/x")).toBe(true);
  expect(looksLikeLink("trina")).toBe(false);
});
