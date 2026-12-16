/**
 * The 7-day warmup plan for new Instagram accounts, as pure functions
 * (Garreth's ticket, 2026-12-16; Czedrick's go-ahead the same day).
 *
 * THE PLAN. An account on the plan (a `warmup_plans` row) is warmed for 7
 * days by the robot. On day 8 it may go live, but only once at least 10
 * warmups are finished (Czedrick: "going live on Day 8 only after at least 10
 * finished warmups"). Going live unpauses its posting and records the date;
 * the scheduler then gives it 1 post a day for a week, 2 a day the next week,
 * and its normal cadence after that (v_scheduler_account_config_all).
 *
 * GOING LIVE BY ITSELF (Czedrick, 2026-12-17: "build the automatic go
 * live"). The morning run of the automatic holds goes live for every account
 * that is due (day 8 or later, 10 finished warmups), on a working day, with
 * no automatic hold open other than the plan's own (canGoLiveByItself). The
 * Go live button stays for the day an account reaches its 10th warmup after
 * that morning's run. The Facebook mirror is still set up by hand: the To-do
 * list asks for it on the go-live day.
 *
 * THE HEALTH CHECK (rule plan_views, run with the other automatic holds). For
 * the first 21 days after going live, if views collapse, posting is paused
 * and the plan starts again from that day. Views have collapsed when, among
 * the posts since going live that have a trusted view count, at least 3 have
 * been read and 40% or more got 10 views or fewer; or when every post of one
 * posting day got 0 views.
 *
 * Accounts with no plan row are not touched by anything here.
 *
 * The reading and writing are in src/lib/data/warmup-plans.ts and
 * src/server/auto-holds.ts; everything here can be tested without a database.
 */
import { SESSION_TARGET_MINUTES } from "@/lib/data/warmup-sessions";
import { MIN_READ_AGE_HOURS, etDay, type PostRead } from "@/lib/data/auto-hold-rules";
import type { TodoItem } from "@/lib/data/todo-placeholder";

/** Days of warming before go-live is due: it is due on day 8. */
export const PLAN_WARMUP_DAYS = 7;
/** Finished warmups needed before going live (Czedrick, 2026-12-16). */
export const GO_LIVE_MIN_WARMUPS = 10;
/** Days after going live that the health check watches. */
export const PLAN_WATCH_DAYS = 21;
/** A post at this many views or fewer counts as a low one. */
export const PLAN_LOW_VIEWS = 10;
/** Share of read posts at PLAN_LOW_VIEWS or fewer that trips the check. */
export const PLAN_LOW_SHARE = 0.4;
/**
 * Read posts needed before the low-views share is judged. Without it one
 * 5-view post on the first day would be "100% low". Not in the ticket; added
 * when it was built (2026-12-16).
 */
export const PLAN_MIN_READ_POSTS = 3;

/** A YYYY-MM-DD date moved by whole days. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier. */
export function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The date go-live is due: day 8 of the plan. */
export function goLiveDueOn(startedOn: string): string {
  return addDays(startedOn, PLAN_WARMUP_DAYS);
}

/** One warmup session row, as much of it as the count needs. */
export interface PlanSession {
  startedAt: string;
  minutes: number;
  sessionNo: number;
}

/**
 * Warmups finished on or after `fromDay`. A warmup is one (New York day,
 * session number); it is finished once its minutes, added up over every row
 * for it, reach the session target, the same rule the To-do list uses. The
 * robot's and a person's count alike.
 */
export function finishedWarmups(sessions: PlanSession[], fromDay: string): number {
  const minutes = new Map<string, number>();
  for (const s of sessions) {
    const day = etDay(new Date(s.startedAt));
    if (day < fromDay) continue;
    const key = `${day}#${s.sessionNo}`;
    minutes.set(key, (minutes.get(key) ?? 0) + s.minutes);
  }
  let done = 0;
  for (const m of minutes.values()) if (m >= SESSION_TARGET_MINUTES) done += 1;
  return done;
}

/** The New York day of the first finished warmup in these sessions, or null. */
export function firstFinishedDay(sessions: PlanSession[]): string | null {
  const minutes = new Map<string, number>();
  for (const s of sessions) {
    const key = `${etDay(new Date(s.startedAt))}#${s.sessionNo}`;
    minutes.set(key, (minutes.get(key) ?? 0) + s.minutes);
  }
  let first: string | null = null;
  for (const [key, m] of minutes) {
    const day = key.split("#")[0]!;
    if (m >= SESSION_TARGET_MINUTES && (first === null || day < first)) first = day;
  }
  return first;
}

export interface PlanRow {
  startedOn: string;
  wentLiveOn: string | null;
}

/**
 * warming  before day 8
 * waiting  day 8 or later, but fewer than 10 warmups finished
 * due      day 8 or later and 10 finished: time to go live
 * live     gone live
 */
export type PlanStage = "warming" | "waiting" | "due" | "live";

export interface PlanStatus {
  stage: PlanStage;
  /** Day of the plan today, 1 = started_on. */
  planDay: number;
  dueOn: string;
  finished: number;
  needed: number;
  /** Posting week since going live: 1 (1 a day), 2 (2 a day), 3 (normal). Null before. */
  postingWeek: 1 | 2 | 3 | null;
  /** The last day of the health check's watch, while it is watching. */
  watchUntil: string | null;
}

export function planStatus(plan: PlanRow, finished: number, today: string): PlanStatus {
  const dueOn = goLiveDueOn(plan.startedOn);
  const base = {
    planDay: daysFrom(plan.startedOn, today) + 1,
    dueOn,
    finished,
    needed: GO_LIVE_MIN_WARMUPS,
  };
  if (plan.wentLiveOn) {
    const since = daysFrom(plan.wentLiveOn, today);
    const lastWatched = addDays(plan.wentLiveOn, PLAN_WATCH_DAYS - 1);
    return {
      ...base,
      stage: "live",
      postingWeek: since < 7 ? 1 : since < 14 ? 2 : 3,
      watchUntil: today <= lastWatched ? lastWatched : null,
    };
  }
  const stage: PlanStage = today < dueOn ? "warming" : finished >= GO_LIVE_MIN_WARMUPS ? "due" : "waiting";
  return { ...base, stage, postingWeek: null, watchUntil: null };
}

/**
 * Whether the morning run puts this account live by itself: it is due (day 8
 * or later and 10 finished warmups), it is a working day (somebody is there
 * to set up the Facebook mirror), and no automatic hold is open on it other
 * than the plan's own plan_views, which going live ends. A robot_failing hold
 * means its warmups are not happening, so it waits.
 */
export function canGoLiveByItself(stage: PlanStage, workingDay: boolean, openHoldRules: readonly string[]): boolean {
  return stage === "due" && workingDay && openHoldRules.every((r) => r === "plan_views");
}

/**
 * The To-do item for an account on the plan, from day 8:
 * - waiting: a row that only says how many finished warmups it has;
 * - due: a Go live button (the morning run goes live by itself, so this is
 *   only seen when the 10th warmup came after that run);
 * - live since today: set up its Facebook mirror.
 * Null while it is still warming, and on later days once it is live.
 */
export function goLiveItem(
  accountId: string,
  profile: string,
  status: PlanStatus,
  wentLiveToday = false,
): TodoItem | null {
  const live = status.stage === "live";
  if (live && !wentLiveToday) return null;
  if (!live && status.stage !== "due" && status.stage !== "waiting") return null;
  const ready = status.stage === "due";
  return {
    id: `gl${accountId}`,
    kind: "golive",
    label: live
      ? "Went live today: set up its Facebook mirror"
      : ready
        ? "Go live: unpause posting and set up its Facebook mirror"
        : `Go live waits: ${status.finished} of ${status.needed} warmups finished`,
    due: "Today",
    status: "todo",
    goLive: {
      profile,
      ready,
      ...(live ? { live: true } : {}),
      finished: status.finished,
      needed: status.needed,
      dueOn: status.dueOn,
    },
  };
}

// ------------------------------------------------------------- health check

/** Whether the health check is watching this account today. */
export function inWatch(wentLiveOn: string | null, today: string): boolean {
  if (!wentLiveOn) return false;
  const since = daysFrom(wentLiveOn, today);
  return since >= 0 && since < PLAN_WATCH_DAYS;
}

export interface PlanViewsVerdict {
  trip: boolean;
  why: string | null;
  /** Posts with a trusted read since going live. */
  read: number;
  /** Of those, at PLAN_LOW_VIEWS or fewer. */
  low: number;
  /** The posting day whose every post got 0 views, if any. */
  zeroDay: string | null;
}

/**
 * Whether views have collapsed since the account went live.
 *
 * Only posts made on or after the go-live day count. A view count is trusted
 * once it was read 12 hours or more after the post went up, the same line the
 * zero-views rule uses; the best trusted reading of a post is its count.
 * A post with no trusted reading yet is left out of the share, and holds back
 * its day from being called a 0-view day.
 */
export function planViewsCollapsed(reads: PostRead[], wentLiveOn: string): PlanViewsVerdict {
  const posts = new Map<string, { day: string; best: number | null }>();
  for (const r of reads) {
    const day = etDay(new Date(r.postedAt));
    if (day < wentLiveOn) continue;
    const post = posts.get(r.postId) ?? { day, best: null };
    const ageHours = (Date.parse(r.readAt) - Date.parse(r.postedAt)) / 3_600_000;
    if (r.views !== null && ageHours >= MIN_READ_AGE_HOURS) {
      post.best = Math.max(post.best ?? 0, r.views);
    }
    posts.set(r.postId, post);
  }

  const readPosts = [...posts.values()].filter((p) => p.best !== null);
  const low = readPosts.filter((p) => p.best! <= PLAN_LOW_VIEWS).length;

  const byDay = new Map<string, (number | null)[]>();
  for (const p of posts.values()) byDay.set(p.day, [...(byDay.get(p.day) ?? []), p.best]);
  const zeroDay =
    [...byDay.entries()]
      .filter(([, views]) => views.length > 0 && views.every((v) => v === 0))
      .map(([day]) => day)
      .sort()[0] ?? null;

  const lowTrip = readPosts.length >= PLAN_MIN_READ_POSTS && low / readPosts.length >= PLAN_LOW_SHARE;
  const why = lowTrip
    ? `${low} of ${readPosts.length} posts since going live got ${PLAN_LOW_VIEWS} views or fewer`
    : zeroDay
      ? `every post on ${zeroDay} got 0 views`
      : null;
  return { trip: why !== null, why, read: readPosts.length, low, zeroDay };
}

// ------------------------------------------------------------ weekly count

export interface WeekCount {
  /** Monday of the week, YYYY-MM-DD (New York). */
  weekOf: string;
  started: number;
  wentLive: number;
  lost: number;
}

/** The go-live target per week (Garreth's ticket: 4 to 5 new accounts a week). */
export const WEEKLY_GO_LIVE_TARGET = { min: 4, max: 5 } as const;

/** The Monday on or before a date. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * Per account: the New York day it first finished a warmup, first went live
 * and was banned (any may be null). Counted into the last `weeks` Monday to
 * Sunday weeks ending with the week of `today`, newest first.
 */
export function weeklyCounts(
  accounts: { firstWarmup: string | null; wentLive: string | null; banned: string | null }[],
  today: string,
  weeks = 8,
): WeekCount[] {
  const thisWeek = mondayOf(today);
  const out: WeekCount[] = [];
  for (let i = 0; i < weeks; i += 1) out.push({ weekOf: addDays(thisWeek, -7 * i), started: 0, wentLive: 0, lost: 0 });
  const index = new Map(out.map((w, i) => [w.weekOf, i]));
  const bump = (day: string | null, key: "started" | "wentLive" | "lost") => {
    if (!day || day > today) return;
    const i = index.get(mondayOf(day));
    if (i !== undefined) out[i]![key] += 1;
  };
  for (const a of accounts) {
    bump(a.firstWarmup, "started");
    bump(a.wentLive, "wentLive");
    bump(a.banned, "lost");
  }
  return out;
}
