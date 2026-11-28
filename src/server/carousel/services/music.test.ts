import { describe, expect, it } from "vitest";
import { chooseTrack, type TrackRow } from "./music";

const library: TrackRow[] = [
  { id: "1", artist: "Ayla Hart", title: "Slow Morning", pillar_fit: ["universal"], usage_count: 4 },
  { id: "2", artist: "Noor", title: "Glass Water", pillar_fit: ["universal"], usage_count: 0 },
];

describe("the track a deck is given (PR #31 review item 7)", () => {
  it("keeps the writer's track when the library has it", () => {
    expect(chooseTrack(library, "Ayla Hart - Slow Morning", "deck-1", null)).toEqual({ music: "Ayla Hart - Slow Morning", status: "found", asked: null });
  });
  it("says so when it swaps in a library track, and keeps what was asked for", () => {
    const t = chooseTrack(library, "Someone Else - Not In The Library", "deck-1", null);
    expect(t.status).toBe("substituted");
    expect(t.asked).toBe("Someone Else - Not In The Library");
    expect(library.map((r) => `${r.artist} - ${r.title}`)).toContain(t.music);
  });
  it("is a plain pick when the writer asked for nothing", () => {
    expect(chooseTrack(library, null, "deck-1", null).status).toBe("found");
  });
  it("is not found only when the library is empty", () => {
    expect(chooseTrack([], "Someone Else - Not In The Library", "deck-1", null)).toEqual({ music: "Someone Else - Not In The Library", status: "not_found", asked: "Someone Else - Not In The Library" });
  });
});

describe("trending songs come first (weekly music refresh, 2026-11-18)", () => {
  const withTrend: TrackRow[] = [
    ...library,
    { id: "3", artist: "Teddy Swims", title: "What More Can I Say", pillar_fit: ["universal"], usage_count: 9, is_trending: true },
  ];
  it("picks a trending song even when an older one is less used", () => {
    for (const seed of ["a", "b", "deck-1", "deck-2"]) {
      expect(chooseTrack(withTrend, null, seed, null).music).toBe("Teddy Swims - What More Can I Say");
    }
  });
  it("still keeps the writer's own track when the library has it", () => {
    expect(chooseTrack(withTrend, "Noor - Glass Water", "deck-1", null).music).toBe("Noor - Glass Water");
  });
});

describe("songs cleared for business use on TikTok come first (Promote, 2026-11-28)", () => {
  const mixed: TrackRow[] = [
    { id: "1", artist: "Beyoncé", title: "CUFF IT", pillar_fit: ["universal"], usage_count: 0, is_trending: true, tiktok_commerce_cleared: false },
    { id: "2", artist: "Noor", title: "Glass Water", pillar_fit: ["universal"], usage_count: 0, tiktok_commerce_cleared: null },
    { id: "3", artist: "LEL", title: "Take Me Down", pillar_fit: ["universal"], usage_count: 7, tiktok_commerce_cleared: true },
  ];
  it("picks the cleared song over trending, less used and unchecked ones", () => {
    for (const seed of ["a", "b", "deck-1", "deck-2"]) {
      expect(chooseTrack(mixed, null, seed, null).music).toBe("LEL - Take Me Down");
    }
  });
  it("swaps a writer's track that is known not to be cleared, and says so", () => {
    expect(chooseTrack(mixed, "Beyoncé - CUFF IT", "deck-1", null)).toEqual({ music: "LEL - Take Me Down", status: "substituted", asked: "Beyoncé - CUFF IT" });
  });
  it("keeps a writer's track that is only unchecked", () => {
    expect(chooseTrack(mixed, "Noor - Glass Water", "deck-1", null).music).toBe("Noor - Glass Water");
  });
  it("falls back to the old rules when no song is cleared", () => {
    const none = mixed.map((r) => ({ ...r, tiktok_commerce_cleared: false }));
    expect(chooseTrack(none, null, "deck-1", null).music).toBe("Beyoncé - CUFF IT");
  });
});
