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
  weeklyBudget: number;
  /** Comments bought on each picked post, the planted story included. */
  commentsPerPost: number;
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

/** Comments bought on a picked post unless someone changes it, and the range allowed (the database holds the same). */
export const COMMENTS_PER_POST_DEFAULT = 10;
export const COMMENTS_PER_POST_MIN = 3;
export const COMMENTS_PER_POST_MAX = 30;

export async function getCommentStrategySettings(): Promise<CommentStrategySettings> {
  const [s] = await sbRest<{ started_at: string | null; buying_on: boolean; max_picks_per_day: number; test_weeks_end: string | null; weekly_budget_usd: string | number; comments_per_post: number }[]>(
    "comment_strategy_settings?select=started_at,buying_on,max_picks_per_day,test_weeks_end,weekly_budget_usd,comments_per_post",
  );
  return {
    startedAt: s?.started_at ?? null,
    buyingOn: !!s?.buying_on,
    maxPicksPerDay: s?.max_picks_per_day ?? 2,
    testWeeksEnd: s?.test_weeks_end ?? null,
    weeklyBudget: Number(s?.weekly_budget_usd ?? 56),
    commentsPerPost: s?.comments_per_post ?? COMMENTS_PER_POST_DEFAULT,
  };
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

/** How many days of picked posts the Results card lists: long enough to see each one's week-later reading. */
export const RESULT_DAYS = 14;

/**
 * A picked post and what happened after (CS-01, group 4): its comment set,
 * whether it was bought and landed, the real comments, and its views a day
 * and a week later. Test-week picks have no set: nothing was bought.
 */
export interface PickedResult {
  id: number;
  account: string;
  permalink: string | null;
  postedAt: string;
  phase: "test" | "buying" | null;
  views: number | null;
  usualViews: number | null;
  day1Views: number | null;
  day1Comments: number | null;
  week1Views: number | null;
  week1Comments: number | null;
  set: {
    status: string;
    ordering: boolean;
    cost: number | null;
    landed: number;
    ordered: number;
    plantedLanded: boolean;
    commentsTotal: number | null;
    commentsReal: number | null;
    note: string | null;
    writerError: string | null;
    reply: "todo" | "done" | "skipped" | null;
  } | null;
}

export async function getPickedResults(days = RESULT_DAYS): Promise<PickedResult[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = await sbRest<
    {
      id: number; account_handle: string; permalink: string | null; posted_at: string; phase: PickedResult["phase"]; views: number | null;
      usual_views: number | null; day1_views: number | null; day1_comments: number | null; week1_views: number | null; week1_comments: number | null;
      set: {
        status: string; order_status: string | null; order_cost: string | number | null; comments_total: number | null; comments_real: number | null;
        strategy_note: string | null; writer_error: string | null; reply_status: "todo" | "done" | "skipped" | null;
        comment_set_items: { kind: string; status: string }[];
      } | null;
    }[]
  >(
    "comment_strategy_checks?select=id,account_handle,permalink,posted_at,phase,views,usual_views,day1_views,day1_comments,week1_views,week1_comments," +
      "set:comment_sets!comment_strategy_checks_comment_set_id_fkey(status,order_status,order_cost,comments_total,comments_real,strategy_note,writer_error,reply_status,comment_set_items(kind,status))" +
      `&picked=is.true&posted_at=gte.${since}&order=posted_at.desc&limit=100`,
  );
  return rows.map((r) => {
    const items = (r.set?.comment_set_items ?? []).filter((i) => i.kind !== "her_reply");
    return {
      id: r.id,
      account: r.account_handle,
      permalink: r.permalink,
      postedAt: r.posted_at,
      phase: r.phase,
      views: r.views,
      usualViews: r.usual_views,
      day1Views: r.day1_views,
      day1Comments: r.day1_comments,
      week1Views: r.week1_views,
      week1Comments: r.week1_comments,
      set: r.set
        ? {
            status: r.set.status,
            ordering: r.set.order_status === "placing",
            cost: r.set.order_cost === null ? null : Number(r.set.order_cost),
            landed: items.filter((i) => i.status === "delivered").length,
            ordered: items.length,
            plantedLanded: items.some((i) => i.kind === "planted_story" && i.status === "delivered"),
            commentsTotal: r.set.comments_total,
            commentsReal: r.set.comments_real,
            note: r.set.strategy_note,
            writerError: r.set.writer_error,
            reply: r.set.reply_status,
          }
        : null,
    };
  });
}

/** Dollars spent on picked posts this week, Monday to Sunday in New York. */
export async function getWeekSpend(now = new Date()): Promise<number> {
  const today = nyDay(now.toISOString());
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
  const monday = new Date(Date.parse(`${today}T12:00:00Z`) - weekday * 86_400_000).toISOString().slice(0, 10);
  const rows = await sbRest<{ order_cost: string | number | null; ordered_at: string }[]>(
    `comment_sets?select=order_cost,ordered_at&strategy_check_id=not.is.null&order_status=eq.placed&ordered_at=gte.${new Date(now.getTime() - 8 * 86_400_000).toISOString()}`,
  );
  return rows.filter((r) => nyDay(r.ordered_at) >= monday).reduce((sum, r) => sum + Number(r.order_cost ?? 0), 0);
}

/**
 * The videos answering planted comments (CS-10): made in the lane of the post
 * the comment is under, due 4 days after the comment went live. Open ones,
 * and ones finished in the last RESULT_DAYS days. `storyId` is the planted
 * comment in the story bank: the story a hand-made lane (Story Wall) makes
 * its batch from.
 */
export interface ReplyPost {
  id: number;
  account: string | null;
  postUrl: string | null;
  lane: string;
  storyId: number;
  comment: string;
  dueBy: string;
  status: "to_make" | "made" | "posted" | "skipped";
  contentId: string | null;
  /** Still not posted and past its 4 days. */
  late: boolean;
}

export async function getReplyPosts(days = RESULT_DAYS, now = new Date()): Promise<ReplyPost[]> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString();
  const rows = await sbRest<
    {
      id: number; lane: string; story_id: number; comment_text: string; due_by: string; status: ReplyPost["status"];
      content_id: string | null; post_url: string | null; set: { account_handle: string | null } | null;
    }[]
  >(
    "comment_reply_posts?select=id,lane,story_id,comment_text,due_by,status,content_id,post_url,set:comment_sets(account_handle)" +
      `&or=(status.in.(to_make,made),done_at.gte.${since})&order=due_by&limit=100`,
  );
  return rows.map((r) => ({
    id: r.id,
    account: r.set?.account_handle ?? null,
    postUrl: r.post_url,
    lane: r.lane,
    storyId: r.story_id,
    comment: r.comment_text,
    dueBy: r.due_by,
    status: r.status,
    contentId: r.content_id,
    late: (r.status === "to_make" || r.status === "made") && Date.parse(r.due_by) < now.getTime(),
  }));
}
