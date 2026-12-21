import { describe, expect, it } from "vitest";
import { type AllPostRow, CSV_HEADER, formatLabel, parseRange, toCsv } from "@/lib/data/all-posts-rules";

const row = (over: Partial<AllPostRow> = {}): AllPostRow => ({
  platform: "tiktok",
  account: "maya_journey",
  postId: "1",
  postUrl: "https://www.tiktok.com/@maya_journey/video/1",
  postedAt: "2026-12-08T19:05:00Z",
  format: "photo",
  contentType: "Camera Roll Story",
  caption: "hello",
  views: 200,
  likes: 10,
  comments: 2,
  boughtComments: null,
  shares: 1,
  saves: 3,
  engagement: 16,
  measuredAt: "2026-12-09T06:00:00Z",
  forYou: "recommended",
  aiLabel: false,
  ...over,
});

describe("parseRange", () => {
  it("covers From's New York midnight up to the midnight after To", () => {
    const r = parseRange("2026-12-01", "2026-12-07");
    expect(r).toEqual({ ok: true, fromIso: "2026-12-01T05:00:00.000Z", toIso: "2026-12-08T05:00:00.000Z" });
  });

  it("uses summer time when the day is in summer", () => {
    const r = parseRange("2026-07-04", "2026-07-04");
    expect(r).toEqual({ ok: true, fromIso: "2026-07-04T04:00:00.000Z", toIso: "2026-07-05T04:00:00.000Z" });
  });

  it("refuses bad, backwards and missing dates", () => {
    expect(parseRange("2026-12-07", "2026-12-01").ok).toBe(false);
    expect(parseRange("12/01/2026", "2026-12-07").ok).toBe(false);
    expect(parseRange(null, "2026-12-07").ok).toBe(false);
    expect(parseRange("2020-01-01", "2026-12-07").ok).toBe(false);
  });
});

describe("toCsv", () => {
  it("writes a header and one line per post, in New York time", () => {
    const lines = toCsv([row()]).replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(lines[0]).toBe(CSV_HEADER.join(","));
    expect(lines[1]).toBe(
      "TikTok,maya_journey,2026-12-08 14:05,https://www.tiktok.com/@maya_journey/video/1,Camera Roll Story,Carousel,hello,200,10,2,0,1,3,16,8.00,2026-12-09 01:00,Recommended,No",
    );
  });

  it("writes TikTok's verdict, and leaves it blank where there is none", () => {
    const held = toCsv([row({ forYou: "held_back", aiLabel: true })]).trimEnd().split("\r\n")[1]!;
    expect(held.endsWith(",Held back,Yes")).toBe(true);
    const fb = toCsv([row({ platform: "facebook", forYou: null, aiLabel: null })]).trimEnd().split("\r\n")[1]!;
    expect(fb.endsWith("01:00,,")).toBe(true);
  });

  it("writes the bought comments next to the count", () => {
    expect(toCsv([row({ comments: 14, boughtComments: 10 })])).toContain(",10,14,10,1,3,");
    expect(toCsv([row({ comments: null })])).toContain(",10,,,1,3,");
  });

  it("quotes captions with commas, quotes and line breaks", () => {
    const csv = toCsv([row({ caption: 'He said "no",\nso I left' })]);
    expect(csv).toContain('"He said ""no"",\nso I left"');
  });

  it("stops a caption from running as a spreadsheet formula", () => {
    expect(toCsv([row({ caption: "=HYPERLINK(1)" })])).toContain(",'=HYPERLINK(1),");
  });

  it("leaves missing numbers blank, never 0, and writes the username as it is", () => {
    const line = toCsv([row({ platform: "facebook", account: "Maya Page", views: null, engagement: null })])
      .trimEnd()
      .split("\r\n")[1]!;
    expect(line.startsWith("Facebook,Maya Page,")).toBe(true);
    expect(line).toContain(",hello,,10,2,0,1,3,,,");
  });
});

describe("formatLabel", () => {
  it("names a TikTok photo post a carousel and an Instagram video a reel", () => {
    expect(formatLabel("tiktok", "photo")).toBe("Carousel");
    expect(formatLabel("instagram", "video")).toBe("Reel");
    expect(formatLabel("instagram", null)).toBe("");
  });
});
