import { describe, expect, it } from "vitest";
import { countForYou, matchesForYou, readAiLabel, readForYou } from "./tiktok-for-you-rules";

describe("readForYou", () => {
  it("reads TikTok's not-for-feed marker", () => {
    expect(readForYou("true")).toBe("held_back");
    expect(readForYou("false")).toBe("recommended");
    expect(readForYou(true)).toBe("held_back");
  });
  it("leaves a post without the marker unknown, not recommended", () => {
    expect(readForYou(null)).toBeNull();
    expect(readForYou(undefined)).toBeNull();
    expect(readForYou("")).toBeNull();
  });
});

describe("readAiLabel", () => {
  it("reads created_by_ai", () => {
    expect(readAiLabel("true")).toBe(true);
    expect(readAiLabel("false")).toBe(false);
    expect(readAiLabel(null)).toBeNull();
  });
});

describe("filters and counts", () => {
  const posts = [
    { forYou: "recommended" as const, aiLabel: false },
    { forYou: "recommended" as const, aiLabel: true },
    { forYou: "held_back" as const, aiLabel: true },
    { forYou: null, aiLabel: null },
  ];
  it("counts AI labels on top of the For You status", () => {
    expect(countForYou(posts)).toEqual({ posts: 4, recommended: 2, heldBack: 1, aiLabel: 2 });
  });
  it("filters by status or by AI label", () => {
    expect(posts.filter((p) => matchesForYou(p, "all"))).toHaveLength(4);
    expect(posts.filter((p) => matchesForYou(p, "tiktok"))).toHaveLength(3);
    expect(posts.filter((p) => matchesForYou(p, "recommended"))).toHaveLength(2);
    expect(posts.filter((p) => matchesForYou(p, "held_back"))).toHaveLength(1);
    expect(posts.filter((p) => matchesForYou(p, "ai_label"))).toHaveLength(2);
  });
});
