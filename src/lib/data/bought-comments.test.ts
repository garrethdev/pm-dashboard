import { describe, expect, it } from "vitest";
import { boughtCount, boughtOn, buildLookup, linkKey, type BoughtSet } from "@/lib/data/bought-comments";

const items = (delivered: number, planned: number) => [
  ...Array.from({ length: delivered }, () => ({ kind: "real", status: "delivered" })),
  ...Array.from({ length: planned }, () => ({ kind: "real", status: "planned" })),
  { kind: "her_reply", status: "delivered" },
];
const set = (over: Partial<BoughtSet>): BoughtSet => ({
  platform: "instagram",
  post_id: null,
  post_url: null,
  order_quantity: 10,
  last_checked_at: null,
  comment_set_items: [],
  ...over,
});

describe("bought comments", () => {
  it("reads an Instagram link down to its shortcode, whatever its form", () => {
    expect(linkKey("https://www.instagram.com/reel/DggEgh8SZNE/")).toBe("instagram:DggEgh8SZNE");
    expect(linkKey("https://instagram.com/kathy/p/DggEgh8SZNE?igsh=x")).toBe("instagram:DggEgh8SZNE");
    expect(linkKey("https://www.facebook.com/reel/1776514967341125/")).toBe("facebook.com/reel/1776514967341125");
    expect(linkKey(null)).toBeNull();
  });

  it("counts what the delivery check saw, else what was ordered; never her reply", () => {
    expect(boughtCount(set({ last_checked_at: "2026-12-21", comment_set_items: items(7, 3) }))).toBe(7);
    expect(boughtCount(set({ comment_set_items: items(0, 10) }))).toBe(10);
  });

  it("matches a Generator set by link and a Strategy set by media id", () => {
    const lookup = buildLookup([
      set({ post_id: "4044252293032940356", post_url: "https://www.instagram.com/reel/DggEgh8SZNE/", last_checked_at: "x", comment_set_items: items(10, 0) }),
      set({ post_id: "17987574777138724", post_url: "https://www.instagram.com/reel/DhNbenKNkNf/", order_quantity: 10 }),
      set({ platform: "facebook", post_id: "122121478959296536", post_url: "https://www.facebook.com/reel/1776514967341125" }),
    ]);
    expect(boughtOn(lookup, "instagram", "18113500595329420", "https://www.instagram.com/reel/DggEgh8SZNE/", 14)).toBe(10);
    expect(boughtOn(lookup, "instagram", "17987574777138724", null, 30)).toBe(10);
    expect(boughtOn(lookup, "facebook", "122121478959296536", null, 4)).toBe(4);
    expect(boughtOn(lookup, "instagram", "999", "https://www.instagram.com/reel/OTHER/", 5)).toBeNull();
    expect(boughtOn(lookup, "tiktok", "17987574777138724", null, 5)).toBeNull();
  });
});
