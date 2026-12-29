import type { PickedResult, Winner } from "@/lib/data/comment-strategy";

/**
 * "Top picks" (2026-12-29): the first-hour picks and the
 * already winning posts of the last 7 days in one list, each with the one
 * thing to do next. A video nobody can buy for any more (turned down, or its
 * day passed) is left out; Picked posts below still shows it.
 */
export const VIDEO_DAYS = 7;
/** A post is approved and bought within this long of going up or being added (the database holds the same). */
const BUY_WINDOW_MS = 24 * 3_600_000;
/** The set has to be started within this long. */
const WRITE_WINDOW_MS = 12 * 3_600_000;

export type VideoState = "add" | "writing" | "failed" | "review" | "buying" | "bought";

export interface CommentVideo {
  /** The first-hour check's id. */
  id: number;
  from: "predicted" | "winning";
  state: VideoState;
  account: string;
  permalink: string | null;
  contentType: string | null;
  postedAt: string;
  views: number | null;
  timesUsual: number | null;
  setId: string | null;
  comments: { kind: string; text: string }[];
  /** When the chance to buy ends; null once bought or before it is added. */
  closesAt: string | null;
  landed: number;
  ordered: number;
  note: string | null;
}

const ORDER: VideoState[] = ["review", "failed", "add", "writing", "buying", "bought"];

function stateOf(r: PickedResult, buyingOn: boolean, now: number): VideoState | null {
  const age = now - Date.parse(r.commentsFrom);
  const s = r.set;
  if (!s) return buyingOn && (r.phase === "buying" || r.winner) && age < WRITE_WINDOW_MS ? "writing" : null;
  if (s.status === "ordered" || s.status === "delivered") return "bought";
  if (s.ordering) return "buying";
  if (age >= BUY_WINDOW_MS) return null;
  if (s.status === "writing") return "writing";
  if (s.status === "failed") return "failed";
  if (s.status === "drafted") return "review";
  if (s.status === "approved") return "buying";
  return null;
}

export function commentVideos(results: PickedResult[], winners: Winner[], buyingOn: boolean, now = new Date()): CommentVideo[] {
  const since = now.getTime() - VIDEO_DAYS * 86_400_000;
  const picked = results.flatMap((r): CommentVideo[] => {
    const state = Date.parse(r.postedAt) >= since ? stateOf(r, buyingOn, now.getTime()) : null;
    if (!state) return [];
    const seen = [r.views, r.day1Views, r.week1Views, r.latestViews].filter((v): v is number => v !== null);
    return [
      {
        id: r.id,
        from: r.winner ? "winning" : "predicted",
        state,
        account: r.account,
        permalink: r.permalink,
        contentType: r.contentType,
        postedAt: r.postedAt,
        views: seen.length ? Math.max(...seen) : null,
        // A winner was added for its views since, not for its first hour.
        timesUsual: r.winner ? null : r.timesUsual,
        setId: r.set?.id ?? null,
        comments: r.set?.comments ?? [],
        closesAt: state === "bought" ? null : new Date(Date.parse(r.commentsFrom) + BUY_WINDOW_MS).toISOString(),
        landed: r.set?.landed ?? 0,
        ordered: r.set?.ordered ?? 0,
        note: r.set?.note ?? null,
      },
    ];
  });
  const listed = new Set(picked.map((v) => v.id));
  const toAdd = winners
    .filter((w) => !listed.has(w.id))
    .map((w): CommentVideo => ({
      id: w.id,
      from: "winning",
      state: "add",
      account: w.account,
      permalink: w.permalink,
      contentType: w.contentType,
      postedAt: w.postedAt,
      views: w.views,
      timesUsual: w.timesUsual,
      setId: null,
      comments: [],
      closesAt: null,
      landed: 0,
      ordered: 0,
      note: null,
    }));
  return [...picked, ...toAdd].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (b.views ?? 0) - (a.views ?? 0));
}
