import type { AnalyticsPlatform } from "@/lib/platform";
import { addDays, startOfEtDay } from "@/lib/data/work-week-rules";
import type { ForYou } from "@/lib/data/tiktok-for-you-rules";

/**
 * The parts of the All posts card and its CSV that need no database: the row,
 * the date range check and the file itself (Garreth 2026-12-09). Kept apart
 * from all-posts.ts so the card can import them without pulling the server
 * reads into the browser.
 */

export interface AllPostRow {
  platform: AnalyticsPlatform;
  account: string;
  postId: string;
  postUrl: string | null;
  postedAt: string;
  /** Media kind as the platform reports it: video, photo, carousel. */
  format: string | null;
  contentType: string | null;
  caption: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Of `comments`, how many we bought (CS-11); null when none were. The rest are real. */
  boughtComments: number | null;
  shares: number | null;
  saves: number | null;
  engagement: number | null;
  /** When the numbers were last read from the platform. */
  measuredAt: string | null;
  /** TikTok only: shown in For You or held back, as of `measuredAt`. Null on
   *  Instagram, Facebook, and a TikTok post read without the marker. */
  forYou: ForYou | null;
  /** TikTok only: TikTok labelled the post as AI-made. */
  aiLabel: boolean | null;
}

export type AllPostsPlatform = "all" | AnalyticsPlatform;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** The widest range one request may ask for; all of history is under two years. */
export const MAX_RANGE_DAYS = 800;

/**
 * Check a From/To pair of New York dates and turn it into the instants it
 * covers: From's midnight up to (not including) the midnight after To.
 */
export function parseRange(
  from: string | null,
  to: string | null,
): { ok: true; fromIso: string; toIso: string } | { ok: false; error: string } {
  if (!from || !to || !YMD.test(from) || !YMD.test(to)) return { ok: false, error: "Dates must be YYYY-MM-DD." };
  if (Number.isNaN(Date.parse(`${from}T00:00:00Z`)) || Number.isNaN(Date.parse(`${to}T00:00:00Z`))) {
    return { ok: false, error: "Dates must be YYYY-MM-DD." };
  }
  if (from > to) return { ok: false, error: "From is after To." };
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_RANGE_DAYS) return { ok: false, error: "That range is too long." };
  return { ok: true, fromIso: startOfEtDay(from).toISOString(), toIso: startOfEtDay(addDays(to, 1)).toISOString() };
}

const PLATFORM_NAME: Record<AnalyticsPlatform, string> = { tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook" };

/** The post's kind in words, the way the account page's All posts tab says it. */
export function formatLabel(platform: AnalyticsPlatform, format: string | null): string {
  if (format === "carousel") return "Carousel";
  if (format === "photo") return platform === "tiktok" ? "Carousel" : "Photo";
  if (format === "video") return platform === "tiktok" ? "Video" : "Reel";
  return "";
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Text starting with = + - or @ would be run as a formula by Excel and
  // Sheets. A leading apostrophe makes them show it as text.
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** "2026-12-08 14:05" in New York time. */
function etStamp(iso: string | null): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

export const CSV_HEADER = [
  "Platform",
  "Username",
  "Posted (ET)",
  "Post link",
  "Content type",
  "Format",
  "Caption",
  "Views",
  "Likes",
  "Comments",
  "Bought comments",
  "Shares",
  "Saves",
  "Total engagement",
  "Engagement rate %",
  "Numbers as of (ET)",
  "TikTok For You",
  "TikTok AI label",
];

const FOR_YOU_CSV: Record<ForYou, string> = { recommended: "Recommended", held_back: "Held back" };

/** The CSV file, with a byte-order mark so Excel reads emoji and accents right. */
export function toCsv(rows: AllPostRow[]): string {
  const line = (values: unknown[]) => values.map(csvCell).join(",") + "\r\n";
  let out = "﻿" + line(CSV_HEADER);
  for (const r of rows) {
    const rate = r.engagement !== null && r.views ? ((r.engagement / r.views) * 100).toFixed(2) : "";
    out += line([
      PLATFORM_NAME[r.platform],
      // No @: Excel reads a cell starting with @ as a formula.
      r.account,
      etStamp(r.postedAt),
      r.postUrl,
      r.contentType,
      formatLabel(r.platform, r.format),
      r.caption,
      r.views,
      r.likes,
      r.comments,
      // Blank when the comment count is, like every missing number.
      r.comments === null ? null : (r.boughtComments ?? 0),
      r.shares,
      r.saves,
      r.engagement,
      rate,
      etStamp(r.measuredAt),
      r.forYou ? FOR_YOU_CSV[r.forYou] : "",
      r.aiLabel === null ? "" : r.aiLabel ? "Yes" : "No",
    ]);
  }
  return out;
}
