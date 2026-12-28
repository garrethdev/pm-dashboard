import { describe, expect, it } from "vitest";
import { womenAndMen } from "./deep-bits";

describe("womenAndMen", () => {
  it("leaves out Facebook's Unknown and TikTok's Other, which used to hide the bar", () => {
    expect(womenAndMen([{ name: "Women", pct: 78.8 }, { name: "Men", pct: 20.1 }, { name: "Unknown", pct: 1.3 }])).toEqual([{ name: "Women", pct: 78.8 }, { name: "Men", pct: 20.1 }]);
    expect(womenAndMen([{ name: "Female", pct: 82 }, { name: "Male", pct: 18 }, { name: "Other", pct: 0 }])?.map((g) => g.name)).toEqual(["Female", "Male"]);
    expect(womenAndMen([])).toBeNull();
  });
});
