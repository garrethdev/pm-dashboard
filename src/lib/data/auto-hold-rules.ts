/**
 * The two automatic account rules, as pure functions (Garreth, 2026-11-25).
 *
 * RULE 1, zero views (TikTok only). An account whose last three posts all got
 * 0 views has its posting paused and its warmups handed to a person. After 2
 * days on which both warmups were finished by hand, it is put back the way it
 * was. If it gets three 0-view posts in a row AGAIN after that, it stays
 * paused and the bell asks for it to be retired: "Having consecutive 0 view
 * post even after human intervention is a clear signal of a collapsing
 * account that we should retire."
 *
 * RULE 2, robot failing (TikTok and Instagram). An Automated account that has
 * gone 2 working days without a finished warmup is handed to a person, then
 * back to Automated once one warmup has been done by hand (Czedrick changed it
 * from "both of a day's warmups" on 2026-12-07: Yurie does one hand warmup an account a
 * day, so holds stayed open for up to 11 days).
 *
 * Days off never count (Garreth: "No, Sunday should not count").
 *
 * The reading and writing are in src/server/auto-holds.ts; everything here can
 * be tested without a database.
 */
import { SESSION_TARGET_MINUTES, SESSIONS_PER_DAY, sessionTargetMinutes } from "@/lib/data/warmup-sessions";
import { isDayOff, workingDaysBetween } from "@/lib/data/work-week-rules";

/**
 * plan_views (2026-12-16) is the 7-day warmup plan's own health check; its
 * rule is in warmup-plan-rules.ts. It pauses posting only, and ends when the
 * account goes live again after a new round of the plan.
 */
export type HoldRule = "zero_views" | "zero_views_again" | "robot_failing" | "plan_views";
export type HoldOutcome = "restored" | "overridden" | "retired";

/** Days of finished hand warmups before a zero-views hold is put back. */
export const ZERO_VIEWS_HOLD_DAYS = 2;
/** Days of finished hand warmups before a robot-failing hold is put back. */
export const ROBOT_FAILING_HOLD_DAYS = 1;
/**
 * Hand warmups that make a robot-failing hold's day count: one, not both
 * (Czedrick, 2026-12-07). A zero-views hold still needs both warmups on each day.
 */
export const ROBOT_FAILING_WARMUPS_PER_DAY = 1;
/** Full working days with no finished warmup before Rule 2 steps in. */
export const ROBOT_FAILING_MISSED_DAYS = 2;
/** Posts in a row at 0 views that set Rule 1 off. */
export const ZERO_STREAK = 3;
/**
 * A view count read sooner than this after posting is not trusted to be 0.
 * The same line the ban baseline uses (2026-11-06): reads under 12 hours old
 * are ignored, because TikTok often has not counted anything yet.
 */
export const MIN_READ_AGE_HOURS = 12;

/** The New York calendar date of an instant, as YYYY-MM-DD. */
export function etDay(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(at);
}

function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- Rule 1

/** One reading of one post's views, as the analytics robots record it. */
export interface PostRead {
  postId: string;
  postedAt: string;
  views: number | null;
  /** When this reading was taken. */
  readAt: string;
  /** TikTok marked the post "held back from For You" (is_nff_or_nr). */
  heldBack?: boolean;
}

/**
 * Whether TikTok held back all three of the account's newest posts
 * (2026-12-11). The second way into Rule 1, beside three 0-view posts.
 *
 * The flag is TikTok's own verdict on the post, so it needs no 12-hour wait:
 * 94% of held-back posts end at 10 views or fewer, and in the backtest of all
 * posts since July, three held back in a row was followed by more dead posts
 * 73% of the time. The looser "2 of the last 3" only names the account
 * collapsing on the Accounts page; pausing it takes all 3.
 */
export function hasHeldBackStreak(reads: PostRead[], since: string | null = null): boolean {
  const posts = new Map<string, { postedAt: string; held: boolean }>();
  const after = since ? Date.parse(since) : null;
  for (const r of reads) {
    if (after !== null && Date.parse(r.postedAt) <= after) continue;
    const post = posts.get(r.postId) ?? { postedAt: r.postedAt, held: false };
    post.held = post.held || r.heldBack === true;
    posts.set(r.postId, post);
  }
  const newest = [...posts.values()]
    .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, ZERO_STREAK);
  return newest.length === ZERO_STREAK && newest.every((p) => p.held);
}

/**
 * Whether the account's newest three posts all got 0 views.
 *
 * Only posts made after `since` count: after a hold ends, the zeros that set
 * it off must not set it off again.
 *
 * Every one of the three must have a reading taken at least 12 hours after it
 * went up, and the best of those readings must be exactly 0. A post too new
 * to have such a reading means "not yet": the answer waits for it rather than
 * skipping past it, because skipping would judge older posts while the newest
 * one may already be doing fine.
 */
export function hasZeroStreak(reads: PostRead[], since: string | null = null): boolean {
  const posts = new Map<string, { postedAt: string; best: number | null }>();
  const after = since ? Date.parse(since) : null;
  for (const r of reads) {
    if (after !== null && Date.parse(r.postedAt) <= after) continue;
    const post = posts.get(r.postId) ?? { postedAt: r.postedAt, best: null };
    const ageHours = (Date.parse(r.readAt) - Date.parse(r.postedAt)) / 3_600_000;
    if (r.views !== null && ageHours >= MIN_READ_AGE_HOURS) {
      post.best = Math.max(post.best ?? 0, r.views);
    }
    posts.set(r.postId, post);
  }
  const newest = [...posts.values()]
    .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, ZERO_STREAK);
  return newest.length === ZERO_STREAK && newest.every((p) => p.best === 0);
}

// ---------------------------------------------------------------- Rule 2

/**
 * Full working days with no finished warmup, counted between the last
 * finished one (or the move onto the phone, for an account never warmed) and
 * today. Today is not counted: at the time of the check it has barely begun.
 * Days off are left out.
 *
 * Last warmed Monday, checked early Thursday: Tuesday and Wednesday were
 * missed, so 2.
 */
export function missedWarmupDays(
  lastFinishedAt: string | null,
  movedToDeviceAt: string | null,
  now: Date,
  daysOff: readonly number[],
): number | null {
  const from = lastFinishedAt ?? movedToDeviceAt;
  if (!from) return null;
  const fromDay = etDay(new Date(from));
  const yesterday = addDays(etDay(now), -1);
  if (yesterday <= fromDay) return 0;
  return workingDaysBetween(fromDay, yesterday, daysOff);
}

// ------------------------------------------------------------- restoring

export interface SessionLite {
  startedAt: string;
  minutes: number;
  sessionNo: number;
  mode: "manual" | "script";
}

/**
 * New York days, from `startDay` on, on which at least `perDay` of the day's
 * warmups were finished by hand. Minutes add up per session across rows, the
 * same way the To-do list decides a warmup is done.
 */
export function daysWarmupsDone(
  sessions: SessionLite[],
  startDay: string,
  perDay: number,
  target: number = SESSION_TARGET_MINUTES,
): number {
  const minutes = new Map<string, number>();
  for (const s of sessions) {
    if (s.mode !== "manual") continue;
    const day = etDay(new Date(s.startedAt));
    if (day < startDay) continue;
    const key = `${day}#${s.sessionNo}`;
    minutes.set(key, (minutes.get(key) ?? 0) + s.minutes);
  }
  const days = new Set<string>();
  for (const key of minutes.keys()) days.add(key.split("#")[0]!);
  let done = 0;
  for (const day of days) {
    let finished = 0;
    for (let n = 1; n <= SESSIONS_PER_DAY; n += 1) {
      if ((minutes.get(`${day}#${n}`) ?? 0) >= target) finished += 1;
    }
    if (finished >= perDay) done += 1;
  }
  return done;
}

/** Days on which both of the day's warmups were finished by hand. */
export function daysBothWarmupsDone(sessions: SessionLite[], startDay: string): number {
  return daysWarmupsDone(sessions, startDay, SESSIONS_PER_DAY);
}

// ------------------------------------------------------------- open holds

export interface OpenHold {
  rule: HoldRule;
  startDay: string;
  daysNeeded: number | null;
}

export interface HeldAccountNow {
  isActive: boolean;
  postingPaused: boolean;
  warmupMode: "manual" | "script";
  /** The account's app: TikTok has its own done line (sessionTargetMinutes). */
  platform?: string | null;
}

/**
 * What to do with a hold that is still open.
 *
 * A person always wins: if somebody unpaused a paused account, or set a
 * handed-over account back to Automated, the dashboard steps aside rather
 * than fight them.
 */
export function settleOpenHold(
  hold: OpenHold,
  account: HeldAccountNow | null,
  sessions: SessionLite[],
): HoldOutcome | null {
  if (!account || !account.isActive) return "retired";
  if (hold.rule === "robot_failing") {
    if (account.warmupMode === "script") return "overridden";
  } else if (!account.postingPaused) {
    return "overridden";
  }
  if (hold.rule === "zero_views_again" || hold.daysNeeded === null) return null;
  const perDay = hold.rule === "robot_failing" ? ROBOT_FAILING_WARMUPS_PER_DAY : SESSIONS_PER_DAY;
  return daysWarmupsDone(sessions, hold.startDay, perDay, sessionTargetMinutes(account.platform)) >= hold.daysNeeded ? "restored" : null;
}

/** Whether a day is one the team works (for starting Rule 2). */
export function isWorkingDay(day: string, daysOff: readonly number[]): boolean {
  return !isDayOff(day, daysOff);
}

// ------------------------------------------------------------------ copy

/** "@name", or the profile when the account has no username yet. */
export function accountName(username: string | null, profile: string): string {
  return username ? `@${username}` : profile;
}

export interface BellCopy {
  severity: "critical" | "warning" | "success" | "info";
  title: string;
  body: string;
}

/** The default reason a zero-views hold starts (the other: TikTok held back the last 3 posts). */
const ZERO_WHY = "last 3 posts got 0 views";

export function startCopy(rule: HoldRule, name: string, missedDays?: number, why: string = ZERO_WHY): BellCopy {
  switch (rule) {
    case "zero_views":
      return {
        severity: "warning",
        title: `${name} paused: ${why}`,
        body: `Posting paused and warmups set to Manual. It goes back after ${ZERO_VIEWS_HOLD_DAYS} days of hand warmups`,
      };
    case "zero_views_again":
      return {
        severity: "critical",
        title:
          why === ZERO_WHY
            ? `${name} got 0 views again. Retire it?`
            : `${name} held back again. Retire it?`,
        body:
          why === ZERO_WHY
            ? "Its last 3 posts got 0 views after the hand warmups too. Posting stays paused"
            : "TikTok held back its last 3 posts after the hand warmups too. Posting stays paused",
      };
    case "robot_failing":
      return {
        severity: "warning",
        title: `${name} warmups set to Manual`,
        body: `No finished robot warmup in ${missedDays ?? ROBOT_FAILING_MISSED_DAYS} working days. Back to Automated after one hand warmup`,
      };
    case "plan_views":
      return {
        severity: "warning",
        title: `${name} paused: ${why}`,
        body: "Posting paused; warmups go on as they were. The 7-day plan starts again today, and it goes live again by itself after 7 days and 10 finished warmups",
      };
  }
}

export function restoreCopy(rule: HoldRule, name: string, prevMode: string | null): BellCopy {
  const mode = prevMode === "script" ? "Automated" : "Manual";
  if (rule === "robot_failing") {
    return {
      severity: "success",
      title: `${name} warmups back to Automated`,
      body: "A warmup was done by hand",
    };
  }
  if (rule === "plan_views") {
    return {
      severity: "success",
      title: `${name} posting again`,
      body: "It went live again after another round of the 7-day plan, at 1 post a day",
    };
  }
  return {
    severity: "success",
    title: `${name} posting again`,
    body: `${ZERO_VIEWS_HOLD_DAYS} days of hand warmups done. Posting resumed and warmups back to ${mode}`,
  };
}
