import { describe, expect, it } from "vitest";
import { fitOf, outlierNumber, stripStockPhrase } from "./handler-fit";

// Real Handler picks seen on 2026-12-02.
const breakupSlideshow = {
  format: "slideshow",
  mediaType: "slideshow",
  niche: "Breakup Recovery",
  note: "A timeline progression slideshow you can use to promote a lifestyle app - show an emotional healing journey, reveal the tracker streak, then flip to the dramatic ex text payoff.",
  industry: "lifestyle",
  durationSec: null,
  outlier: 55,
  pullStars: 5,
};
const couplesQuiz = {
  format: "slideshow",
  mediaType: "slideshow",
  niche: "Couple Questions App",
  note: "A multiple-choice quiz slideshow you can use to market a lifestyle app - presenting four future-planning questions for couples before dropping an App Store search call-to-action.",
  industry: "lifestyle",
  durationSec: null,
  outlier: 47,
  pullStars: 5,
};

describe("fits us (Garreth, 2026-12-02)", () => {
  it("rates a story-told breakup slideshow as 'could fit' when it ends on an app pitch", () => {
    const f = fitOf(breakupSlideshow);
    expect(f.label).toBe("could");
    expect(f.reasons).toContain("Ends on an app pitch, which we would cut");
  });
  it("rates the same slideshow a fit without the app pitch", () => {
    expect(fitOf({ ...breakupSlideshow, note: "A timeline slideshow - an emotional healing journey after the breakup, then the ex texts" }).label).toBe("fits");
  });
  it("keeps a couples quiz that ends on the App Store, marked 'doesn't fit yet', not hidden", () => {
    const f = fitOf(couplesQuiz);
    expect(f.label).toBe("not_yet");
    expect(f.reasons).toContain("A quiz");
  });
  it("does not read 'friend bets' or a health & fitness app as our topics (seen on the first run, 2026-12-02)", () => {
    const f = fitOf({ format: "silent_ugc", mediaType: "video", niche: "Social Step Tracking", note: "A friendly competition hook you can use to market a health & fitness app - open on outdoor walking footage detailing high-stakes friend bets, then reveal the social gamified leaderboard.", industry: "health_fitness", durationSec: 9, outlier: 80, pullStars: 5 });
    expect(f.reasons).toContain("None of our topics");
    expect(f.reasons).not.toContain("Tells a story");
    expect(f.reasons).toContain("Ends on an app pitch, which we would cut");
    expect(f.label).not.toBe("fits");
  });
  it("does not read a share prompt that tags a friend as our topic", () => {
    const f = fitOf({ format: "slideshow", mediaType: "slideshow", niche: "Nicotine Cessation", note: "A myth-busting slideshow you can use to promote a health & fitness app - striking through daunting quitting beliefs, replacing them with reassuring truths, and ending on a friend-tagging share prompt.", industry: "health_fitness", durationSec: null, outlier: 30, pullStars: 4 });
    expect(f.reasons).toContain("None of our topics");
  });
  it("reads 'reveal your approved profile' as the app's part", () => {
    const f = fitOf({ format: "silent_ugc", mediaType: "video", niche: "Exclusive Dating", note: "A greenscreen flex hook you can use to market a dating app - flash the exclusive acceptance email, reveal your approved profile, then smirk", industry: "other", durationSec: 8, outlier: 526, pullStars: 5 });
    expect(f.reasons).toContain("Ends on an app pitch, which we would cut");
  });
  it("rewards the Story Wall shape: a short silent text-over-footage video on our topics", () => {
    const f = fitOf({ format: "silent_ugc", mediaType: "video", niche: "Family drama", note: "my mother-in-law said this to me at thanksgiving, story in text over a kitchen clip", industry: "lifestyle", durationSec: 8, outlier: 134, pullStars: 5 });
    expect(f.label).toBe("fits");
    expect(f.reasons).toContain("Short loop, like Story Wall");
  });
  it("marks a game ad with someone talking to camera as not yet", () => {
    const f = fitOf({ format: "talking_head", mediaType: "video", niche: "Puzzle game", note: "A reaction hook you can use to promote a games app - download now", industry: "games", durationSec: 20, outlier: 10, pullStars: 3 });
    expect(f.label).toBe("not_yet");
  });
  it("never scores an app demo", () => {
    expect(fitOf({ ...breakupSlideshow, format: "app_demo" }).score).toBe(0);
  });
  it("ignores Handler's stock phrase when looking for an app pitch", () => {
    expect(stripStockPhrase("A slideshow you can use to promote a lifestyle app - a story")).toBe("A slideshow  - a story");
    expect(stripStockPhrase("A hook you can use to market a health & fitness app - walking")).toBe("A hook  - walking");
    const f = fitOf({ ...breakupSlideshow, note: "A slideshow you can use to promote a lifestyle app - her divorce story told in texts" });
    expect(f.reasons).not.toContain("Ends on an app pitch, which we would cut");
  });
  it("keeps every score between 0 and 100", () => {
    const f = fitOf({ format: "animation", mediaType: "video", niche: "Crypto", note: "download the app store tracker quiz", industry: "finance", durationSec: 30, outlier: 1, pullStars: 1 });
    expect(f.score).toBe(0);
  });
});

describe("Handler's outlier label", () => {
  it("reads 55×, 1.2k× and plain numbers", () => {
    expect(outlierNumber("55×")).toBe(55);
    expect(outlierNumber("1.2k×")).toBe(1200);
    expect(outlierNumber(1607)).toBe(1607);
    expect(outlierNumber(null)).toBeNull();
  });
});
