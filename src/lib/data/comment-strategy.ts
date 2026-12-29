/**
 * Comment Strategy page reads (group 1, "First-hour check"; plan in
 * docs/COMMENT-STRATEGY-PLAN.md). Read-only, so the MCP server may import it;
 * Yurie's add/remove is `setCommentStrategyPick` in comment-writes.ts.
 * Both tables are service-role only. Nothing is cached: a post turns from
 * waiting to checked while the page is open.
 */

import { sbRest, sbRpc } from "@/lib/data/supabase";

/** How many New York days the page lists. */
export const CHECK_DAYS = 3;

export interface CommentStrategySettings {
  startedAt: string | null;
  buyingOn: boolean;
  /** Posts that get comments in a week, Sunday to Saturday in New York (2026-12-29). */
  maxPicksPerWeek: number;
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
  const [s] = await sbRest<{ started_at: string | null; buying_on: boolean; max_picks_per_week: number; test_weeks_end: string | null; weekly_budget_usd: string | number; comments_per_post: number }[]>(
    "comment_strategy_settings?select=started_at,buying_on,max_picks_per_week,test_weeks_end,weekly_budget_usd,comments_per_post",
  );
  return {
    startedAt: s?.started_at ?? null,
    buyingOn: !!s?.buying_on,
    maxPicksPerWeek: s?.max_picks_per_week ?? 30,
    testWeeksEnd: s?.test_weeks_end ?? null,
    weeklyBudget: Number(s?.weekly_budget_usd ?? 120),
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
  contentType: string | null;
  postedAt: string;
  /** When its day to be approved and bought starts: when it went up, or was added by hand. */
  commentsFrom: string;
  /** Added from Winning now, not picked by its first hour. */
  winner: boolean;
  phase: "test" | "buying" | null;
  views: number | null;
  usualViews: number | null;
  timesUsual: number | null;
  /** Read every 3 hours while the post is under 3 days old. */
  latestViews: number | null;
  day1Views: number | null;
  day1Comments: number | null;
  week1Views: number | null;
  week1Comments: number | null;
  set: {
    id: string;
    status: string;
    ordering: boolean;
    /** Its day passed without being bought: it never will be. */
    expired: boolean;
    cost: number | null;
    landed: number;
    ordered: number;
    plantedLanded: boolean;
    commentsTotal: number | null;
    commentsReal: number | null;
    note: string | null;
    writerError: string | null;
    reply: "todo" | "done" | "skipped" | null;
    /** Every comment in the set, her reply included, in order. */
    comments: { kind: string; text: string }[];
  } | null;
}

export async function getPickedResults(days = RESULT_DAYS): Promise<PickedResult[]> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = await sbRest<
    {
      id: number; account_handle: string; permalink: string | null; content_type: string | null; posted_at: string; comments_from: string; winner_added_at: string | null; phase: PickedResult["phase"]; views: number | null;
      usual_views: number | null; times_usual: string | number | null; latest_views: number | null; day1_views: number | null; day1_comments: number | null; week1_views: number | null; week1_comments: number | null;
      set: {
        id: string; status: string; order_status: string | null; order_cost: string | number | null; comments_total: number | null; comments_real: number | null;
        strategy_note: string | null; writer_error: string | null; reply_status: "todo" | "done" | "skipped" | null;
        comment_set_items: { position: number; kind: string; status: string; text: string }[];
      } | null;
    }[]
  >(
    "comment_strategy_checks?select=id,account_handle,permalink,content_type,posted_at,comments_from,winner_added_at,phase,views,usual_views,times_usual,latest_views,day1_views,day1_comments,week1_views,week1_comments," +
      "set:comment_sets!comment_strategy_checks_comment_set_id_fkey(id,status,order_status,order_cost,comments_total,comments_real,strategy_note,writer_error,reply_status,comment_set_items(position,kind,status,text))" +
      `&or=(picked.is.true,winner_added_at.not.is.null)&posted_at=gte.${since}&order=posted_at.desc&limit=100`,
  );
  return rows.map((r) => {
    const items = (r.set?.comment_set_items ?? []).filter((i) => i.kind !== "her_reply");
    return {
      id: r.id,
      account: r.account_handle,
      permalink: r.permalink,
      contentType: r.content_type,
      postedAt: r.posted_at,
      commentsFrom: r.comments_from,
      winner: r.winner_added_at !== null,
      phase: r.phase,
      views: r.views,
      usualViews: r.usual_views,
      timesUsual: r.times_usual === null ? null : Number(r.times_usual),
      latestViews: r.latest_views,
      day1Views: r.day1_views,
      day1Comments: r.day1_comments,
      week1Views: r.week1_views,
      week1Comments: r.week1_comments,
      set: r.set
        ? {
            id: r.set.id,
            status: r.set.status,
            ordering: r.set.order_status === "placing",
            expired: r.set.order_status === null && Date.now() - Date.parse(r.comments_from) >= 86_400_000,
            cost: r.set.order_cost === null ? null : Number(r.set.order_cost),
            landed: items.filter((i) => i.status === "delivered").length,
            ordered: items.length,
            plantedLanded: items.some((i) => i.kind === "planted_story" && i.status === "delivered"),
            commentsTotal: r.set.comments_total,
            commentsReal: r.set.comments_real,
            note: r.set.strategy_note,
            writerError: r.set.writer_error,
            reply: r.set.reply_status,
            comments: [...r.set.comment_set_items].sort((a, b) => a.position - b.position).map((i) => ({ kind: i.kind, text: i.text })),
          }
        : null,
    };
  });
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

/**
 * Posts with comments we placed against posts of the same content type and
 * platform without, over the last COMPARE_DAYS days (medians; our own
 * comments are left out of the comment figure). Facebook gives no share count.
 */
export const COMPARE_DAYS = 30;

export interface TypeComparison {
  platform: "instagram" | "facebook";
  contentType: string;
  postsWith: number;
  postsWithout: number;
  likes: Pair;
  comments: Pair;
  shares: Pair;
}
export interface Pair {
  with: number | null;
  without: number | null;
}

type Numeric = string | number | null;
const pair = (a: Numeric, b: Numeric): Pair => ({ with: a === null ? null : Number(a), without: b === null ? null : Number(b) });

export async function getTypeComparison(days = COMPARE_DAYS): Promise<TypeComparison[]> {
  const rows = await sbRpc<
    {
      platform: TypeComparison["platform"]; content_type: string; posts_with: number; posts_without: number;
      likes_with: Numeric; likes_without: Numeric; comments_with: Numeric; comments_without: Numeric; shares_with: Numeric; shares_without: Numeric;
    }[]
  >("comment_results_by_type", { p_days: days });
  return rows.map((r) => ({
    platform: r.platform,
    contentType: r.content_type,
    postsWith: r.posts_with,
    postsWithout: r.posts_without,
    likes: pair(r.likes_with, r.likes_without),
    comments: pair(r.comments_with, r.comments_without),
    shares: pair(r.shares_with, r.shares_without),
  }));
}

/** One of a week's ten best comments of ours: by likes, then replies, then how engaged its post is. */
export interface TopComment {
  id: string;
  /** The week's Sunday in New York, by when the comment was bought. */
  week: string;
  place: number;
  comment: string;
  likes: number | null;
  /** Null until the delivery check has read them. */
  replies: number | null;
  platform: "instagram" | "facebook";
  contentType: string;
  account: string | null;
  postUrl: string | null;
  /** The post's likes, real comments and shares together. */
  postEngagement: number | null;
  /** On the week's most-engaged post with comments of ours. */
  topPost: boolean;
}

export async function getTopComments(weeks = 5): Promise<TopComment[]> {
  // Facebook handles are page numbers: show the account's name there, as the Comment Generator does.
  const names = sbRest<{ username: string | null; display_name: string | null }[]>(
    "accounts?select=username,display_name&platform=eq.facebook&display_name=not.is.null",
  );
  const [rows, named] = await Promise.all([sbRpc<
    {
      week_start: string; place: number; item_id: string; comment: string; likes: number | null; replies: number | null; platform: TopComment["platform"];
      content_type: string; account: string | null; post_url: string | null; post_engagement: number | null; post_rank: number | null;
    }[]
  >("comment_top_weekly", { p_weeks: weeks }), names]);
  const nameOf = new Map(named.map((a) => [a.username, a.display_name]));
  return rows.map((r) => ({
    id: r.item_id,
    week: r.week_start,
    place: r.place,
    comment: r.comment,
    likes: r.likes,
    replies: r.replies,
    platform: r.platform,
    contentType: r.content_type,
    account: (r.platform === "facebook" ? nameOf.get(r.account) : null) ?? r.account,
    postUrl: r.post_url,
    postEngagement: r.post_engagement,
    topPost: r.post_rank === 1 && (r.post_engagement ?? 0) > 0,
  }));
}

/**
 * "Winning now" (2026-12-29): Instagram posts of the last 7 days with 1,000
 * views or more and 5 times the account's usual, with no comments coming.
 * A person adds one, and it goes the same way as a first-hour pick.
 */
export interface Winner {
  id: number;
  account: string;
  permalink: string | null;
  contentType: string | null;
  postedAt: string;
  views: number;
  usualViews: number;
  timesUsual: number;
}

export async function getWinners(): Promise<Winner[]> {
  const rows = await sbRpc<
    { id: number; account: string; permalink: string | null; content_type: string | null; posted_at: string; views_now: number; usual_views: number; times_usual: Numeric }[]
  >("comment_strategy_winners", {});
  return rows.map((r) => ({
    id: r.id,
    account: r.account,
    permalink: r.permalink,
    contentType: r.content_type,
    postedAt: r.posted_at,
    views: r.views_now,
    usualViews: r.usual_views,
    timesUsual: Number(r.times_usual),
  }));
}

/**
 * Is it working (2026-12-29): posts that got comments against posts that
 * passed the first hour and got none, and the rest. Medians of posts a day old
 * or more, last COMPARE_DAYS days. Posts added from Winning now are left out:
 * they were winners before their comments.
 */
export interface ScoreRow {
  group: "got" | "passed" | "rest";
  posts: number;
  firstHour: number | null;
  dayLater: number | null;
  /** Views a day later over views at the first hour. */
  growth: number | null;
  weekLater: number | null;
  reached10k: number;
  /** Per post, the bought ones left out. */
  realComments: number | null;
}

const SCORE_ORDER: ScoreRow["group"][] = ["got", "passed", "rest"];

export async function getScorecard(days = COMPARE_DAYS): Promise<ScoreRow[]> {
  const rows = await sbRpc<
    { grp: ScoreRow["group"]; posts: number; first_hour: Numeric; day_later: Numeric; growth: Numeric; week_later: Numeric; reached_10k: number; real_comments: Numeric }[]
  >("comment_strategy_scorecard", { p_days: days });
  const n = (v: Numeric) => (v === null ? null : Number(v));
  return rows
    .map((r) => ({
      group: r.grp,
      posts: r.posts,
      firstHour: n(r.first_hour),
      dayLater: n(r.day_later),
      growth: n(r.growth),
      weekLater: n(r.week_later),
      reached10k: r.reached_10k,
      realComments: n(r.real_comments),
    }))
    .sort((a, b) => SCORE_ORDER.indexOf(a.group) - SCORE_ORDER.indexOf(b.group));
}

/** Picked posts whose comments wait for a yes, and ones the writer could not finish: what the bell reports. */
export interface WaitingSets {
  toApprove: { id: string; closesAt: string }[];
  failed: { id: string; account: string | null }[];
}

export async function getWaitingSets(now = new Date()): Promise<WaitingSets> {
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  const rows = await sbRest<{ id: number; account_handle: string; comments_from: string; set: { id: string; status: string; order_status: string | null; writer_retries: number } }[]>(
    "comment_strategy_checks?select=id,account_handle,comments_from,set:comment_sets!comment_strategy_checks_comment_set_id_fkey!inner(id,status,order_status,writer_retries)" +
      `&or=(picked.is.true,winner_added_at.not.is.null)&comments_from=gt.${dayAgo}&set.status=in.(drafted,failed)&set.order_status=is.null&order=comments_from&limit=100`,
  );
  return {
    toApprove: rows.filter((r) => r.set.status === "drafted").map((r) => ({ id: r.set.id, closesAt: new Date(Date.parse(r.comments_from) + 86_400_000).toISOString() })),
    // A set still being retried fixes itself; only one past its retries needs a person.
    failed: rows.filter((r) => r.set.status === "failed" && r.set.writer_retries >= 3).map((r) => ({ id: r.set.id, account: r.account_handle })),
  };
}
