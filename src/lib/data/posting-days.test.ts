import { describe, expect, it } from "vitest";
import { postDaysLabel, summarizeOverride, type AccountOverride } from "@/lib/data/scheduler-overrides";

const base: AccountOverride = {
  active: true,
  bypassGuards: false,
  maxPostsPerDay: 1,
  glpWeekCap: 3,
  fillerWeekCap: 0,
  onlyContentTypes: null,
  postDays: null,
  note: null,
};

describe("posting days (Czedrick, 2026-12-07)", () => {
  it("names the days Monday first, Sunday last", () => {
    expect(postDaysLabel([6, 2, 4])).toBe("Tue Thu Sat");
    expect(postDaysLabel([0, 1])).toBe("Mon Sun");
  });

  it("shows the days in the Accounts table pill", () => {
    expect(summarizeOverride({ ...base, postDays: [2, 4, 6] }, false).label).toBe(
      "1/day, 3/wk, Tue Thu Sat",
    );
  });

  it("says nothing about days when none are set", () => {
    expect(summarizeOverride(base, false).label).toBe("1/day, 3/wk");
  });
});
