/**
 * Hand warm-up list (Garreth, 2026-12-06): the rules, as plain functions so
 * they can be tested without a database. Reading and writing:
 * src/server/hand-warmups.ts. The To-do cards: src/lib/data/todo.ts.
 *
 * What it is. Every day Yurie gets a short list of real actions to do by hand
 * on the Instagram and Facebook accounts that look in trouble: follow named
 * creators, comment on a named post, react to stories, share or repost to the
 * story, reply to comments on the account's own posts. About five minutes an
 * account. Never "scroll the feed": the robot keeps the two daily scroll
 * sessions, and this list is the social part on top (Garreth, 2026-12-06).
 *
 * Who gets one. The shared verdict in v_account_health_v3 (the row the
 * dashboard and the n8n View-Collapse Detector read) decides, plus the
 * automatic holds and the days since the last warmup:
 *   views_dropped  collapsing or shadowbanned   5 working days, 4 tasks a day
 *   watch          watch                        5 working days, 3 tasks a day
 *   auto_hold      an open account_auto_holds   2 working days, 2 tasks a day
 *   warmup_overdue no warmup in 4 days or more  2 working days, 2 tasks a day
 * Pipeline verdicts (no data, tracking broken, system error) never start a
 * run: they are our problem, not the account's. TikTok is out of scope.
 *
 * Over several days (Garreth, 2026-12-06). A run keeps the same shape each
 * day with different targets, and goes back to creators followed earlier in
 * the run, which is what a real person does and how follow-backs happen. A
 * day not ticked carries over rather than being skipped. A run ends early
 * once the account reads healthy on two checks in a row; one that ends still
 * flagged goes to the bell for Garreth to decide. Yurie never decides.
 *
 * Limits: at most 6 accounts with an open run, at most 2 new follows a day
 * per account (the plan's daily limit is 4, robot included), one story share
 * or repost a day, and never the same creator handed to an account twice for
 * a follow, nor to two accounts on the same day.
 */

import { addDays } from "@/lib/data/story-highlight-rules";
import { isDayOff, workingDaysBetween } from "@/lib/data/work-week-rules";

export type Platform = "instagram" | "facebook";
export const PLATFORMS: readonly Platform[] = ["instagram", "facebook"];

export type RunReason = "views_dropped" | "watch" | "auto_hold" | "warmup_overdue";
export type RunOutcome = "recovered" | "finished" | "no_recovery" | "stopped";
export type TaskStatus = "todo" | "done" | "skipped" | "expired";
export type Action =
  | "follow"
  | "comment"
  | "reply_own"
  | "react_story"
  | "save"
  | "share_story"
  | "repost"
  | "like_more";

/** Most accounts with an open run at once (Garreth's list, 2026-12-06). */
export const MAX_OPEN_RUNS = 6;
/**
 * The most hand warm-up tasks on Yurie's list in one day, across every
 * account, tasks rolled over from earlier days included (Garreth, 2026-12-06:
 * "0-5 tasks per day, 14 is too much to start").
 */
export const DAILY_TASK_CAP = 5;
/** Days without a warmup that put an account on the list. */
export const OVERDUE_DAYS = 4;
/** Healthy readings in a row that end a run early. */
export const HEALTHY_TO_END = 2;
/** Days an account waits after a run before another can start. */
export const REST_DAYS = 3;
/** And after a run that ended with no recovery: Garreth decides first. */
export const REST_AFTER_NO_RECOVERY = 10;
/** The hour the tasks show against on the To-do. */
export const HAND_DUE = "10:00";

export const RUN_DAYS: Record<RunReason, number> = {
  views_dropped: 5,
  watch: 5,
  auto_hold: 2,
  warmup_overdue: 2,
};

export const TASKS_PER_DAY: Record<RunReason, number> = {
  views_dropped: 4,
  watch: 3,
  auto_hold: 2,
  warmup_overdue: 2,
};

/** The worst first, for choosing who gets the last places on the list. */
export const SEVERITY: RunReason[] = ["views_dropped", "watch", "auto_hold", "warmup_overdue"];

/** What Yurie reads on the card, instead of our health words. */
export const REASON_LABEL: Record<RunReason, string> = {
  views_dropped: "Views dropped",
  watch: "Keep an eye",
  auto_hold: "On hold",
  warmup_overdue: "Warm-up overdue",
};

export interface AccountState {
  id: string;
  platform: string | null;
  is_active: boolean | null;
  banned: boolean;
  delivery_mode: string | null;
  device_id: number | null;
  /** v_account_health_v3.health */
  health: string | null;
  days_since_warmup: number | null;
  hasOpenHold: boolean;
}

/** An account a person can work on by hand: live, on a phone, Instagram or Facebook. */
export function workable(a: AccountState): boolean {
  return (
    a.is_active === true &&
    !a.banned &&
    a.delivery_mode === "manual" &&
    a.device_id !== null &&
    (a.platform === "instagram" || a.platform === "facebook")
  );
}

export function isFlaggedHealth(health: string | null): boolean {
  return health === "collapsing" || health === "shadowbanned" || health === "watch";
}

/** Why an account should get a run today, or null when it should not. */
export function reasonFor(a: AccountState): RunReason | null {
  if (!workable(a)) return null;
  if (a.health === "collapsing" || a.health === "shadowbanned") return "views_dropped";
  if (a.health === "watch") return "watch";
  if (a.hasOpenHold) return "auto_hold";
  if (a.days_since_warmup !== null && a.days_since_warmup >= OVERDUE_DAYS) return "warmup_overdue";
  return null;
}

/** One sentence on the card saying why, in plain words. */
export function reasonLine(reason: RunReason, daysSinceWarmup: number | null): string {
  switch (reason) {
    case "views_dropped":
      return "Views have dropped well below similar accounts.";
    case "watch":
      return "Some recent posts got very few views.";
    case "auto_hold":
      return "The dashboard has put this account on hold.";
    case "warmup_overdue":
      return daysSinceWarmup !== null ? `No warm-up for ${daysSinceWarmup} days.` : "No warm-up for several days.";
  }
}

/* ----------------------------------------------------------------- shapes */

/** Where a task's creator comes from: someone new to follow, someone this
 *  account already follows, the creator of an earlier task the same day, or
 *  nobody (the account's own posts). */
type Source = "new" | "followed" | "same0" | "none";
interface Slot {
  action: Action;
  source: Source;
}

const NEW_FOLLOWS: Slot[] = [
  { action: "follow", source: "new" },
  { action: "follow", source: "new" },
  { action: "comment", source: "same0" },
  { action: "reply_own", source: "none" },
];
const STORIES_AND_SAVES: Slot[] = [
  { action: "react_story", source: "followed" },
  { action: "save", source: "followed" },
  { action: "share_story", source: "followed" },
  { action: "like_more", source: "followed" },
];
const GO_BACK: Slot[] = [
  { action: "comment", source: "followed" },
  { action: "repost", source: "followed" },
  { action: "like_more", source: "followed" },
  { action: "reply_own", source: "none" },
];
const STORIES_AGAIN: Slot[] = [
  { action: "react_story", source: "followed" },
  { action: "like_more", source: "followed" },
  { action: "share_story", source: "followed" },
  { action: "save", source: "followed" },
];

/** The shape of each day of a run, repeating after the fifth. Each day is in
 *  order of importance, so a run with fewer tasks a day keeps the first ones. */
const DAY_SHAPES: Slot[][] = [NEW_FOLLOWS, STORIES_AND_SAVES, NEW_FOLLOWS, GO_BACK, STORIES_AGAIN];

export function shapeOfDay(dayNo: number): Slot[] {
  return DAY_SHAPES[(dayNo - 1) % DAY_SHAPES.length]!;
}

/* -------------------------------------------------------------- creators */

export interface Creator {
  id: number;
  platform: string;
  handle: string;
  displayName: string | null;
  followers: number;
}

/** What the planner knows about one account's creators. */
export interface CreatorHistory {
  /** Creators this account follows (creator_follows), oldest follow first. */
  followed: number[];
  /** Every creator ever handed to this account in a follow task. */
  handedForFollow: Set<number>;
  /** Times each creator has come up in this run, for spreading them out. */
  usedInRun: Map<number, number>;
}

export interface PlanContext {
  creators: readonly Creator[];
  /** How many of our accounts follow each creator: the least followed go first. */
  fleetFollows: Map<number, number>;
  /** Creators already handed to some account today, so no two accounts share one. */
  takenToday: Set<number>;
}

export interface TaskSpec {
  position: number;
  action: Action;
  creatorId: number | null;
  creatorHandle: string | null;
}

function pickNew(platform: Platform, history: CreatorHistory, ctx: PlanContext, dayPicks: Set<number>): Creator | null {
  const following = new Set(history.followed);
  const fits = ctx.creators.filter(
    (c) =>
      c.platform === platform &&
      !following.has(c.id) &&
      !history.handedForFollow.has(c.id) &&
      !ctx.takenToday.has(c.id) &&
      !dayPicks.has(c.id),
  );
  return (
    [...fits].sort(
      (a, b) =>
        (ctx.fleetFollows.get(a.id) ?? 0) - (ctx.fleetFollows.get(b.id) ?? 0) ||
        a.followers - b.followers ||
        a.id - b.id,
    )[0] ?? null
  );
}

function pickFollowed(platform: Platform, history: CreatorHistory, ctx: PlanContext, dayPicks: Set<number>): Creator | null {
  const byId = new Map(ctx.creators.filter((c) => c.platform === platform).map((c) => [c.id, c]));
  const order = history.followed.filter((id) => byId.has(id));
  if (order.length === 0) return null;
  // Not one already used today unless there is nobody else; then the one used
  // least in the run; then the oldest follow.
  const ranked = order
    .map((id, i) => ({ id, i, used: history.usedInRun.get(id) ?? 0, today: dayPicks.has(id) ? 1 : 0 }))
    .sort((a, b) => a.today - b.today || a.used - b.used || a.i - b.i);
  return byId.get(ranked[0]!.id) ?? null;
}

/**
 * The tasks for one day of a run. Each slot takes its creator from where the
 * shape says; when there is nobody to take (a thin list, no follows yet) a
 * slot that wanted someone already followed becomes a new follow, and failing
 * that the day keeps one "reply to your own comments" and drops the rest.
 * Picks are added to `ctx.takenToday` and `history` as they are made.
 */
export function planDay(
  dayNo: number,
  reason: RunReason,
  platform: Platform,
  history: CreatorHistory,
  ctx: PlanContext,
  /** Actions this account must not be given today, from what people have
   *  seen on it (blockedActions, 2026-12-15). A blocked slot is left out, and
   *  the fallbacks below never hand out a blocked action either. */
  blocked: ReadonlySet<Action> = new Set(),
): TaskSpec[] {
  const want = TASKS_PER_DAY[reason];
  const ok = (a: Action) => !blocked.has(a);
  const out: TaskSpec[] = [];
  const dayPicks = new Set<number>();
  // The day's first creator, for "comment on her newest post" after a follow.
  const day = { first: null as Creator | null };
  let hasReply = false;
  let follows = 0;

  const take = (action: Action, c: Creator | null) => {
    if (c) {
      dayPicks.add(c.id);
      history.usedInRun.set(c.id, (history.usedInRun.get(c.id) ?? 0) + 1);
      if (action === "follow") {
        ctx.takenToday.add(c.id);
        history.handedForFollow.add(c.id);
        follows += 1;
      }
      if (!day.first) day.first = c;
    }
    if (action === "reply_own") hasReply = true;
    out.push({ position: out.length + 1, action, creatorId: c?.id ?? null, creatorHandle: c?.handle ?? null });
  };

  const replyInstead = () => {
    if (!hasReply && ok("reply_own")) take("reply_own", null);
  };

  for (const slot of shapeOfDay(dayNo)) {
    if (out.length >= want) break;
    if (!ok(slot.action)) continue;
    if (slot.source === "none") {
      replyInstead();
      continue;
    }
    if (slot.source === "same0") {
      if (day.first) take(slot.action, day.first);
      else replyInstead();
      continue;
    }
    let creator: Creator | null = null;
    let action = slot.action;
    if (slot.source === "followed") {
      creator = pickFollowed(platform, history, ctx, dayPicks);
      if (!creator && follows < 2 && ok("follow")) {
        creator = pickNew(platform, history, ctx, dayPicks);
        action = "follow";
      }
    } else if (follows < 2) {
      creator = pickNew(platform, history, ctx, dayPicks);
    }
    if (creator) take(action, creator);
    else replyInstead();
  }
  return out;
}

/* --------------------------------------------- what people have seen */

/**
 * Why a hand task could not be done (Garreth and Yurie, 2026-12-15), picked
 * when it is ticked "Couldn't do it". The database CHECK
 * (supabase/migrations/20261215120000_account_notes_and_signals.sql) lists the
 * same values.
 */
export const SKIP_REASONS = [
  { value: "no_story", label: "No story today" },
  { value: "post_gone", label: "Post or profile gone" },
  { value: "no_comments", label: "No comments to reply to" },
  { value: "action_blocked", label: "Action blocked" },
  { value: "option_missing", label: "Option missing in the app" },
  { value: "other", label: "Something else" },
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number]["value"];
export const SKIP_NOTE_MAX = 500;

export function isSkipReason(v: unknown): v is SkipReason {
  return SKIP_REASONS.some((r) => r.value === v);
}

export function skipReasonLabel(v: string): string {
  return SKIP_REASONS.find((r) => r.value === v)?.label ?? v;
}

/**
 * Something a person saw on one account: a note's ticks (REPORT_TAGS in
 * report-rules.ts), or a skipped task's reason with the task's action.
 */
export type AccountSignal =
  | { kind: "note"; day: string; tags: readonly string[] }
  | { kind: "skip"; day: string; reason: string; action: Action };

/** How long each thing seen keeps an action off the list, in days, today included. */
export const ACTION_BLOCK_DAYS = 3;
export const OPTION_MISSING_DAYS = 14;
export const NO_COMMENTS_DAYS = 3;

/** Everything an "action blocked" stops: following, liking, commenting. */
const BLOCKED_BY_ACTION_BLOCK: readonly Action[] = ["follow", "comment", "like_more", "reply_own", "repost"];
/** What a missing story or repost button stops. */
const BLOCKED_BY_MISSING_OPTION: readonly Action[] = ["share_story", "repost"];

/**
 * The actions an account must not be given today, each with the reason, from
 * what people have seen on it (Garreth, 2026-12-15). Simple, stated rules
 * rather than anything learned: with a handful of runs so far there is
 * nothing to learn from yet.
 *
 *  - "Action blocked" (a note's tick, or a task skipped for it): no follows,
 *    likes, comments, replies or reposts for 3 days. The app is saying stop,
 *    and pushing through is how a block becomes a ban.
 *  - "Story option missing" (tick), or a story share or repost skipped as
 *    "Option missing in the app": no story shares or reposts for 14 days.
 *    The button does not come back in a day.
 *  - A reply task skipped as "No comments to reply to": no reply tasks for
 *    3 days.
 *
 * Other ticks (music unavailable, comments hidden, follower drop, login check,
 * looks normal) are kept and shown, but change nothing here yet.
 */
export function blockedActions(signals: readonly AccountSignal[], today: string): Map<Action, string> {
  const out = new Map<Action, string>();
  const within = (day: string, days: number) => day > addDays(today, -days) && day <= today;
  const block = (actions: readonly Action[], why: string) => {
    for (const a of actions) if (!out.has(a)) out.set(a, why);
  };
  for (const s of signals) {
    if (s.kind === "note") {
      if (s.tags.includes("action_blocked") && within(s.day, ACTION_BLOCK_DAYS)) {
        block(BLOCKED_BY_ACTION_BLOCK, "Action blocked");
      }
      if (s.tags.includes("story_missing") && within(s.day, OPTION_MISSING_DAYS)) {
        block(BLOCKED_BY_MISSING_OPTION, "Story option missing");
      }
    } else {
      if (s.reason === "action_blocked" && within(s.day, ACTION_BLOCK_DAYS)) {
        block(BLOCKED_BY_ACTION_BLOCK, "Action blocked");
      }
      if (
        s.reason === "option_missing" &&
        (s.action === "share_story" || s.action === "repost") &&
        within(s.day, OPTION_MISSING_DAYS)
      ) {
        block(BLOCKED_BY_MISSING_OPTION, "Story option missing");
      }
      if (s.reason === "no_comments" && s.action === "reply_own" && within(s.day, NO_COMMENTS_DAYS)) {
        block(["reply_own"], "No comments to reply to");
      }
    }
  }
  return out;
}

/** The longest any signal reaches back, for how far the planner reads. */
export const SIGNAL_LOOKBACK_DAYS = Math.max(ACTION_BLOCK_DAYS, OPTION_MISSING_DAYS, NO_COMMENTS_DAYS);

/* ------------------------------------------------------------- wording */

export function creatorName(platform: Platform, handle: string): string {
  return platform === "instagram" ? `@${handle}` : handle;
}

export function creatorUrl(platform: Platform, handle: string): string {
  return platform === "instagram"
    ? `https://www.instagram.com/${encodeURIComponent(handle)}/`
    : `https://www.facebook.com/${encodeURIComponent(handle)}`;
}

/** What the task says, in Yurie's words. */
export function taskText(action: Action, platform: Platform, handle: string | null): string {
  const who = handle ? creatorName(platform, handle) : "";
  const ig = platform === "instagram";
  switch (action) {
    case "follow":
      return ig ? `Follow ${who} and like 2 of her posts` : `Follow ${who} and react to 2 of its posts`;
    case "comment":
      return `Comment on ${who}'s newest post`;
    case "reply_own":
      return "Reply to the new comments on this account's own posts";
    case "react_story":
      return `Watch ${who}'s story and react to it`;
    case "save":
      return `Save one of ${who}'s posts`;
    case "share_story":
      return `Share one of ${who}'s posts to this account's story`;
    case "repost":
      return ig ? `Repost one of ${who}'s posts` : `Share one of ${who}'s posts to this account's feed`;
    case "like_more":
      return ig ? `Like 3 of ${who}'s posts` : `React to 3 of ${who}'s posts`;
  }
}

/** A line under the task, where one helps. */
export function taskHint(action: Action, platform: Platform): string | null {
  if (action === "comment") return "Write it yourself, about what is in the post. One short sentence.";
  if (action === "repost" && platform === "instagram")
    return "If there is no Repost button, share it to the story instead.";
  return null;
}

/* ---------------------------------------------------------------- runs */

export interface RunState {
  id: number;
  accountId: string;
  reason: RunReason;
  daysPlanned: number;
  currentDay: number;
  healthyChecks: number;
  checkedOn: string | null;
}

export interface TaskState {
  id: number;
  dayNo: number;
  dueDate: string;
  status: TaskStatus;
}

export type RunStep =
  | { kind: "end"; outcome: RunOutcome; healthyChecks: number; expire: number[] }
  | { kind: "wait"; healthyChecks: number; expire: number[] }
  | { kind: "plan"; dayNo: number; healthyChecks: number; expire: number[] };

/**
 * What a run does today. `dayTasks` are the tasks of its current day.
 *
 *  1. An account that can no longer be worked stops the run.
 *  2. A healthy reading adds one to the count, anything else sets it to 0
 *     (once a day). Two in a row end a views or watch run as recovered.
 *  3. Today's tasks already planned: nothing to do.
 *  4. The current day still has open tasks: they roll over to the next day,
 *     and keep rolling over until each is ticked Done or Couldn't do it
 *     (Garreth, 2026-12-06). The run waits for them.
 *  5. All days done: the run ends, as no_recovery when a views or watch run
 *     is still flagged, otherwise finished.
 *  6. Otherwise the next day is planned for today. Never on a day off.
 */
export function stepRun(
  run: RunState,
  account: AccountState,
  dayTasks: readonly TaskState[],
  today: string,
  daysOff: readonly number[],
): RunStep {
  const open = dayTasks.filter((t) => t.status === "todo").map((t) => t.id);
  const readToday = run.checkedOn === today;
  const healthyChecks = readToday
    ? run.healthyChecks
    : account.health === "healthy"
      ? run.healthyChecks + 1
      : 0;
  const viewsRun = run.reason === "views_dropped" || run.reason === "watch";

  if (!workable(account)) return { kind: "end", outcome: "stopped", healthyChecks, expire: open };
  if (viewsRun && healthyChecks >= HEALTHY_TO_END) {
    return { kind: "end", outcome: "recovered", healthyChecks, expire: open };
  }
  if (dayTasks.some((t) => t.dueDate === today)) return { kind: "wait", healthyChecks, expire: [] };

  if (run.currentDay > 0 && open.length > 0) return { kind: "wait", healthyChecks, expire: [] };
  const expire: number[] = [];
  if (run.currentDay >= run.daysPlanned) {
    const still = viewsRun && isFlaggedHealth(account.health);
    return { kind: "end", outcome: still ? "no_recovery" : "finished", healthyChecks, expire };
  }
  if (isDayOff(today, daysOff)) return { kind: "wait", healthyChecks, expire };
  return { kind: "plan", dayNo: run.currentDay + 1, healthyChecks, expire };
}

export interface EndedRun {
  accountId: string;
  outcome: RunOutcome;
  endedOn: string;
}

/** Whether an account is still resting after its last run. */
export function resting(accountId: string, ended: readonly EndedRun[], today: string, daysOff: readonly number[]): boolean {
  return ended.some((r) => {
    if (r.accountId !== accountId) return false;
    if (r.outcome === "no_recovery") return r.endedOn > addDays(today, -REST_AFTER_NO_RECOVERY);
    return workingDaysBetween(r.endedOn, today, daysOff) < REST_DAYS;
  });
}

/**
 * The accounts that start a run today, worst first, up to the places left
 * under MAX_OPEN_RUNS. Ties go to the account longest without a warmup.
 */
export function chooseNewRuns(
  accounts: readonly AccountState[],
  openRunAccounts: ReadonlySet<string>,
  ended: readonly EndedRun[],
  today: string,
  daysOff: readonly number[],
): { account: AccountState; reason: RunReason }[] {
  if (isDayOff(today, daysOff)) return [];
  const places = MAX_OPEN_RUNS - openRunAccounts.size;
  if (places <= 0) return [];
  return accounts
    .filter((a) => !openRunAccounts.has(a.id) && !resting(a.id, ended, today, daysOff))
    .map((account) => ({ account, reason: reasonFor(account) }))
    .filter((x): x is { account: AccountState; reason: RunReason } => x.reason !== null)
    .sort(
      (a, b) =>
        SEVERITY.indexOf(a.reason) - SEVERITY.indexOf(b.reason) ||
        (b.account.days_since_warmup ?? 0) - (a.account.days_since_warmup ?? 0) ||
        a.account.id.localeCompare(b.account.id, "en", { numeric: true }),
    )
    .slice(0, places);
}

/**
 * Which days of tasks fit under today's cap, in the order given (the caller
 * puts the worst first). A day goes on whole or not at all, so an account
 * never gets half a day; a smaller day further down can still take the room
 * a bigger one left. `used` is what is already on today's list.
 */
export function fitUnderCap(sizes: readonly number[], used: number, cap = DAILY_TASK_CAP): boolean[] {
  let room = Math.max(0, cap - used);
  return sizes.map((n) => {
    if (n === 0 || n > room) return false;
    room -= n;
    return true;
  });
}

/** The order in which runs get the day's room: the worst reason first. */
export function severityRank(reason: RunReason): number {
  return SEVERITY.indexOf(reason);
}
