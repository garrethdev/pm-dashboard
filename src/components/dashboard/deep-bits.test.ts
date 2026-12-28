import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Est, womenAndMen } from "./deep-bits";

describe("womenAndMen", () => {
  it("leaves out Facebook's Unknown and TikTok's Other, which used to hide the bar", () => {
    expect(womenAndMen([{ name: "Women", pct: 78.8 }, { name: "Men", pct: 20.1 }, { name: "Unknown", pct: 1.3 }])).toEqual([{ name: "Women", pct: 78.8 }, { name: "Men", pct: 20.1 }]);
    expect(womenAndMen([{ name: "Female", pct: 82 }, { name: "Male", pct: 18 }, { name: "Other", pct: 0 }])?.map((g) => g.name)).toEqual(["Female", "Male"]);
    expect(womenAndMen([])).toBeNull();
  });
});

describe("Est", () => {
  it("explains an estimated number, and leaves one the app shows alone", () => {
    const html = (estimated: boolean) => renderToStaticMarkup(createElement(Est, { label: "Avg. watch", estimated, how: "avgWatch" }));
    expect(html(false)).toBe("Avg. watch");
    expect(html(true)).toContain("(est.)");
    expect(html(true)).toContain('aria-label="How this is estimated"');
  });
});
