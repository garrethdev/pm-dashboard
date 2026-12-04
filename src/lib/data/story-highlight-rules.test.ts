import { describe, expect, it } from "vitest";
import {
  daysToPlan,
  highlightFor,
  mirrorsOf,
  pickItem,
  planStories,
  storyDaysOfWeek,
  storyAccounts,
  storyStatus,
  weekStart,
  type Placement,
  type StoryAccountRow,
  type StoryItem,
} from "@/lib/data/story-highlight-rules";

const SUNDAY_OFF = [0];

function account(id: string, extra: Partial<StoryAccountRow> = {}): StoryAccountRow {
  return {
    id,
    platform: "instagram",
    character: "Character 6",
    is_active: true,
    banned: false,
    posting_paused: false,
    delivery_mode: "manual",
    device_id: 1,
    mirrors_account_id: null,
    ...extra,
  };
}

/** The first library's mix: 18 pictures, 10 videos, ten categories. */
function library(): StoryItem[] {
  const spec: [string, "image" | "video", string][] = [
    ["S01", "image", "food"], ["S03", "image", "outfit"], ["S04", "image", "family"], ["S05b", "video", "food"],
    ["S06", "image", "scenery"], ["S07", "video", "pet"], ["S08", "image", "selfie"], ["S09", "image", "travel"],
    ["S10c", "video", "scenery"], ["S11", "image", "outfit"], ["S12b", "image", "food"], ["S13b", "video", "family"],
    ["S14b", "image", "home"], ["S16b", "image", "social"], ["S17", "image", "scenery"], ["S18", "video", "travel"],
    ["S19", "image", "food"], ["S20", "image", "outfit"], ["S22", "image", "selfie"], ["S23", "image", "pet"],
    ["S24f", "video", "selfie"], ["S24g", "video", "selfie"], ["S25b", "image", "home"], ["S27", "image", "travel"],
    ["S28f", "video", "her"], ["S28g", "video", "her"], ["S29", "image", "selfie"], ["S30b", "video", "scenery"],
  ];
  return spec.map(([code, mediaType, category]) => ({
    contentId: `SH-20261203-${code}`,
    batch: "2026-12-03",
    code,
    mediaType,
    category,
  }));
}

describe("storyAccounts", () => {
  it("folds a Facebook twin into its Instagram account and keeps a lone Facebook account", () => {
    const rows = [
      account("8"),
      account("79", { platform: "facebook", mirrors_account_id: "8" }),
      account("81", { platform: "facebook", mirrors_account_id: "65" }), // twin retired, not in the list
      account("98", { posting_paused: true }),
      account("99", { character: "Character 5" }),
      account("100", { platform: "tiktok" }),
      account("101", { device_id: null }),
    ];
    expect(storyAccounts(rows).map((a) => a.id)).toEqual(["8", "81"]);
    expect(mirrorsOf(rows).get("8")?.map((a) => a.id)).toEqual(["79"]);
  });

  it("gives a Facebook account its own stories while its Instagram twin is paused", () => {
    const rows = [account("8", { posting_paused: true }), account("79", { platform: "facebook", mirrors_account_id: "8" })];
    expect(storyAccounts(rows).map((a) => a.id)).toEqual(["79"]);
  });
});

describe("planStories over a full week", () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i + 1));
  const monday = "2026-12-07";
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 7 + i));
    return d.toISOString().slice(0, 10);
  });

  // Plan the week the way the daily run does: three days at a time, a day apart.
  function runWeek(stock: StoryItem[]) {
    let existing: Placement[] = [];
    let shelf = [...stock];
    for (const today of week) {
      const { placements } = planStories({
        accounts: ids.map((id) => ({ id })),
        days: daysToPlan(today, SUNDAY_OFF),
        existing,
        stock: shelf,
        daysOff: SUNDAY_OFF,
      });
      existing = [...existing, ...placements];
      const used = new Set(placements.map((p) => p.contentId));
      shelf = shelf.filter((s) => !used.has(s.contentId));
    }
    return existing.filter((p) => weekStart(p.dueDate) === monday);
  }

  const placed = runWeek(library());

  it("uses each item once", () => {
    const ids = placed.map((p) => p.contentId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("gives at most one a day, never on the day off, and at most three a week", () => {
    for (const id of ids) {
      const mine = placed.filter((p) => p.accountId === id);
      expect(new Set(mine.map((p) => p.dueDate)).size).toBe(mine.length);
      expect(mine.length).toBeLessThanOrEqual(3);
      expect(mine.some((p) => p.dueDate === "2026-12-13")).toBe(false);
    }
  });

  it("fills three each when there is stock for it (28 items, 30 wanted: two short)", () => {
    expect(placed.length).toBe(28);
    expect(ids.filter((id) => placed.filter((p) => p.accountId === id).length === 3).length).toBe(8);
  });

  it("never repeats a category in a week and never gives three videos", () => {
    for (const id of ids) {
      const mine = placed.filter((p) => p.accountId === id);
      expect(new Set(mine.map((p) => p.category)).size).toBe(mine.length);
      expect(mine.filter((p) => p.mediaType === "video").length).toBeLessThanOrEqual(2);
    }
  });

  it("spreads the work over the week instead of bunching it", () => {
    const perDay = new Map<string, number>();
    for (const p of placed) perDay.set(p.dueDate, (perDay.get(p.dueDate) ?? 0) + 1);
    for (const n of perDay.values()) expect(n).toBeLessThanOrEqual(6);
  });
});

describe("pickItem", () => {
  const stock = library();

  it("skips the category of the account's previous story, even from last week", () => {
    const placed: Placement[] = [
      { contentId: "x", accountId: "1", dueDate: "2026-12-05", category: "food", mediaType: "image" },
    ];
    const pick = pickItem(1, "2026-12-07", placed, stock.filter((s) => s.mediaType === "image"));
    expect(pick?.category).not.toBe("food");
  });

  it("prefers the category the account has gone longest without", () => {
    const placed: Placement[] = [
      { contentId: "a", accountId: "1", dueDate: "2026-11-30", category: "outfit", mediaType: "image" },
      { contentId: "b", accountId: "1", dueDate: "2026-12-02", category: "family", mediaType: "image" },
    ];
    const only = stock.filter((s) => ["S03", "S04", "S09"].includes(s.code)); // outfit, family, travel
    expect(pickItem(1, "2026-12-07", placed, only)?.category).toBe("travel");
  });

  it("returns nothing rather than break a rule", () => {
    const placed: Placement[] = [
      { contentId: "a", accountId: "1", dueDate: "2026-12-07", category: "food", mediaType: "image" },
    ];
    const onlyFood = stock.filter((s) => s.category === "food");
    expect(pickItem(1, "2026-12-09", placed, onlyFood)).toBeNull();
  });
});

describe("storyDaysOfWeek", () => {
  it("spreads three days over the week and shifts accounts against each other", () => {
    expect(storyDaysOfWeek(6, 0)).toEqual([0, 2, 4]);
    expect(storyDaysOfWeek(6, 1)).toEqual([1, 3, 5]);
    expect(storyDaysOfWeek(5, 1)).toEqual([1, 2, 4]);
    expect(storyDaysOfWeek(7, 2)).toEqual([2, 4, 6]);
    expect(storyDaysOfWeek(2, 0)).toEqual([0, 1]);
  });

  it("does not catch up a week started late", () => {
    // Friday and Saturday only, with plenty of stock: one story each, not two.
    const { placements } = planStories({
      accounts: Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1) })),
      days: ["2026-12-04", "2026-12-05"],
      existing: [],
      stock: library(),
      daysOff: SUNDAY_OFF,
    });
    expect(placements.length).toBe(10);
  });
});

describe("small rules", () => {
  it("files categories under the highlight names", () => {
    expect(highlightFor("pet")).toBe("Pets");
    expect(highlightFor("selfie")).toBe("Me");
    expect(highlightFor("outfit")).toBe("Outfits");
  });

  it("plans three days and skips the day off", () => {
    expect(daysToPlan("2026-12-05", SUNDAY_OFF)).toEqual(["2026-12-05", "2026-12-07"]);
  });

  it("rates the stock the way the regular rows are rated", () => {
    expect(storyStatus(0, 30)).toBe("EMPTY");
    expect(storyStatus(28, 30)).toBe("CRITICAL");
    expect(storyStatus(60, 30)).toBe("ok");
  });
});
