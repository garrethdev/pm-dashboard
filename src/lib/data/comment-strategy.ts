/**
 * Comment Strategy page reads (group 1, "First-hour check"; plan in
 * docs/COMMENT-STRATEGY-PLAN.md). Read-only, so the MCP server may import it;
 * Yurie's add/remove is `setCommentStrategyPick` in comment-writes.ts.
 * Both tables are service-role only. Nothing is cached: a post turns from
 * waiting to checked while the page is open.
 */

import { sbRest } from "@/lib/data/supabase";

/** How many New York days the page lists. */
export const CHECK_DAYS = 3;

export interface CommentStrategySettings {
  startedAt: string | null;
  buyingOn: boolean;
  maxPicksPerDay: number;
  testWeeksEnd: string | null;
}

export interface FirstHourCheck {
  id: number;
  account: string;
  permalink: string | null;
  contentType: string | null;
  postedAt: string;
  dueAt: string;
  status: "waiting" | "checked" | "missed";
  lastError: string | null;
  minutesAfterPost: number | null;
  views: number | null;
  usualViews: number | null;
  usualBasis: "account" | "fleet" | "none" | null;
  timesUsual: number | null;
  picked: boolean;
  autoPick: boolean | null;
  override: "added" | "removed" | null;
  pickReason: string | null;
}

export async function getCommentStrategySettings(): Promise<CommentStrategySettings> {
  const [s] = await sbRest<{ started_at: string | null; buying_on: boolean; max_picks_per_day: number; test_weeks_end: string | null }[]>(
    "comment_strategy_settings?select=started_at,buying_on,max_picks_per_day,test_weeks_end",
  );
  return { startedAt: s?.started_at ?? null, buyingOn: !!s?.buying_on, maxPicksPerDay: s?.max_picks_per_day ?? 2, testWeeksEnd: s?.test_weeks_end ?? null };
}

export async function getFirstHourChecks(days = CHECK_DAYS): Promise<FirstHourCheck[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = await sbRest<
    {
      id: number; account_handle: string; permalink: string | null; content_type: string | null; posted_at: string; due_at: string;
      status: FirstHourCheck["status"]; last_error: string | null; minutes_after_post: number | null; views: number | null;
      usual_views: number | null; usual_basis: FirstHourCheck["usualBasis"]; times_usual: string | number | null; picked: boolean;
      auto_pick: boolean | null; override: FirstHourCheck["override"]; pick_reason: string | null;
    }[]
  >(
    "comment_strategy_checks?select=id,account_handle,permalink,content_type,posted_at,due_at,status,last_error,minutes_after_post,views,usual_views,usual_basis,times_usual,picked,auto_pick,override,pick_reason" +
      `&posted_at=gte.${since}&order=posted_at.desc&limit=300`,
  );
  return rows.map((r) => ({
    id: r.id,
    account: r.account_handle,
    permalink: r.permalink,
    contentType: r.content_type,
    postedAt: r.posted_at,
    dueAt: r.due_at,
    status: r.status,
    lastError: r.last_error,
    minutesAfterPost: r.minutes_after_post,
    views: r.views,
    usualViews: r.usual_views,
    usualBasis: r.usual_basis,
    timesUsual: r.times_usual === null ? null : Number(r.times_usual),
    picked: r.picked,
    autoPick: r.auto_pick,
    override: r.override,
    pickReason: r.pick_reason,
  }));
}

/** The New York calendar day of a time, e.g. "2026-12-21". */
export function nyDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
