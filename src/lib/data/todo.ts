import { getCleanupsByDevice } from "@/lib/data/ban-cleanups";
import { ACCOUNT_FK_COL, ACCOUNT_ID_COL, parseAccountId, type AccountId } from "@/lib/data/account-id";
import { TODO_TAG, TTL, cachedFetcher } from "@/lib/data/cache";
import { sbRest } from "@/lib/data/supabase";
import { runStateFor, type RunRow } from "@/lib/data/warmup-run-state";
import { getRunsOnDay } from "@/lib/data/warmup-runs";
import { getConnectionWarningsToday } from "@/lib/data/warmup-connection";
import { getRestedOnDay, warmupModeForDay } from "@/lib/data/warmup-rest";
import { handleLabel, platformProfileUrl, toPlatform } from "@/lib/platform";
import {
  DAY_NAMES,
  getDaysOff,
  isDayOff,
  weekdayOf,
  workingDaysBetween,
  workingMsBetween,
} from "@/lib/data/work-week";
import {
  sessionTargetMinutes,
  dayRangeET,
  getSessionsOnDay,
  progressToday,
  type WarmupSession,
} from "@/lib/data/warmup-sessions";
import { readStoriesForBoard, type StoryRow } from "@/lib/data/story-highlights";
import { STORY_DUE, STORY_LABEL, highlightFor } from "@/lib/data/story-highlight-rules";
import { readHandTasksForBoard, type HandTaskRow } from "@/lib/data/hand-warmups";
import {
  approvalItem,
  readApprovalsForBoard,
  readRepliesForBoard,
  readReplyVideosForBoard,
  replyVideoItem,
  type ReplyVideoRow,
  replyItem,
  type ApprovalRow,
  type ReplyRow,
} from "@/lib/data/comment-replies";
import { readGoLiveItems } from "@/lib/data/warmup-plans";
import {
  HAND_DUE,
  REASON_LABEL,
  creatorUrl,
  reasonLine,
  taskHint,
  taskText,
  type Platform as HandPlatform,
} from "@/lib/data/hand-warmup-rules";
import type {
  TodoAccount,
  TodoDevice,
  TodoItem,
  TodoItemStatus,
} from "@/lib/data/todo-placeholder";

/**
 * The day's work on the real phones — PF-07.
 *
 * This is the live answer to the question `todo-placeholder.ts` has been
 * answering with invented phones since design ticket P2. It returns exactly
 * the shape that file returns, so the dashboard card and the To-do page draw
 * it without knowing which they were handed.
 *
 * WHERE EACH HALF COMES FROM.
 *  - POSTS are rows of `post_deliveries` (PF-05), handed out by the Posting
 *    Agent fork (PF-06). Everything the row does not hold — the caption to
 *    copy, the media to download, the time it was meant to go out — comes from
 *    `unified_posts`, the view that already flattens every content table into
 *    one shape for the poster.
 *  - WARMUPS are not stored as to-do rows at all. Every account gets two a day
 *    (Garreth, 2026-09-19) and a session is done once its minutes reach the
 *    target, so the two items are DERIVED from `warmup_sessions` (PF-04) each
 *    time this runs. Nothing has to be created at midnight, and a day nobody
 *    looked at still reads correctly afterwards.
 *
 * THE RULES IT ENFORCES, all Garreth's:
 *  - A paused account is given no posts (2026-09-19), but a paused account
 *    with Manual warmup still gets its two warmups (2026-09-23) — see
 *    `workFor` below.
 *  - An unfinished post carries over for three days and then stops (2026-09-19).
 *  - A FAILED post is dumped: it is finished, it never carries over, and it is
 *    never handed out again (2026-09-22).
 *  - An account set to Automated still puts its warmups on the list, as items
 *    nobody can tick, so a script that has stopped shows up as work that never
 *    completes rather than as silence (2026-09-22).
 *  - Nothing is asked for on a day off (Sunday unless changed on Settings;
 *    2026-10-16): no warmups, no open posts. A post left over from the day
 *    before comes back on the next working day, and the day off counts
 *    neither towards its three days of carry-over nor towards overdue.
 *
 * Not cached, the same rule `post-deliveries.ts` gives: this list is written
 * to while it is being looked at, and a cached copy would show an item
 * somebody has just ticked as still outstanding.
 */

/** How many working days an unfinished post keeps appearing (Garreth,
 *  2026-09-19). A day off does not count (2026-10-16). */
export const CARRY_OVER_DAYS = 3;

/**
 * How long a post may sit `queued` before it is overdue.
 *
 * A day, measured from the time the post is due (Garreth, 2026-09-22; the
 * clock is `due_at`, not when it was handed out). Anything still untouched at
 * the same hour tomorrow has had a full working day pass it by. Hand-out itself
 * happens at 01:15 ET, right after planning (2026-11-05).
 *
 * One number for both places that say so — the bell's overdue item and the
 * red Overdue pill on the list (P12, Garreth 2026-09-23) — so the two can
 * never disagree about the same post.
 *
 * Hours on a day off are not counted (2026-10-16): a post handed out on
 * Saturday at 10:00 goes overdue on Monday at 10:00, not on Sunday.
 */
export const OVERDUE_HOURS = 24;

/**
 * How long an open post has waited, once it is overdue: "26 h" under two
 * days, "3 days" after, in working hours. Null while it is not overdue yet.
 * The space is a non-breaking one so a phone never splits the number from its
 * unit.
 */
export function overdueFor(dueAt: string, now: Date, daysOff: readonly number[] = []): string | null {
  const hours = Math.floor(workingMsBetween(new Date(dueAt), now, daysOff) / 3_600_000);
  if (hours < OVERDUE_HOURS) return null;
  return hours >= 48 ? `${Math.floor(hours / 24)}\u00a0days` : `${hours}\u00a0h`;
}

/**
 * How long a scheduled post may go without its link before it reads Link
 * needed: two days from when it was due (Garreth, 2026-10-28). Scheduled is
 * Yurie's part done on time, so it never goes red Overdue; this is only the
 * nudge that a post which should be live by now still owes its link. Counted
 * in working hours, like overdue.
 *
 * A post ticked Posted with no link gets the same two days, counted from the
 * tick: the analytics robots read each account about once a day and attach
 * the link themselves (autolink_hand_posts, Garreth 2026-10-30), so only a
 * post they never found is asked for.
 */
export const LINK_LATE_HOURS = 48;

export function linkLate(dueAt: string, now: Date, daysOff: readonly number[] = []): boolean {
  return workingMsBetween(new Date(dueAt), now, daysOff) >= LINK_LATE_HOURS * 3_600_000;
}

/** When each of the day's two warmups is expected. Times rather than a rule:
 *  the list is read at a glance and "morning" and "evening" need an hour
 *  beside them to sort against the day's posts. */
const WARMUP_DUE = ["08:30", "19:00"];
const WARMUP_LABEL = ["Warmup, morning", "Warmup, evening"];

/**
 * A warmup item's id.
 *
 * Warmups are derived, not stored, so an item needs an id that says what it
 * IS rather than which row it came from: the account, the New York day and
 * which of that day's two sessions. The sheet reads it back to know what to
 * write. Spelled in one place so the two directions cannot drift.
 */
export function warmupItemId(accountId: AccountId, day: string, sessionNo: number): string {
  return `w${accountId}-${day}-${sessionNo}`;
}

export function parseWarmupItemId(
  id: string,
): { accountId: AccountId; day: string; sessionNo: number } | null {
  const m = /^w(\d+)-(\d{4}-\d{2}-\d{2})-([12])$/.exec(id);
  if (!m) return null;
  // The account id stays text: read as a number, a 17-digit one is rounded
  // to an account that does not exist (PF-22).
  const accountId = parseAccountId(m[1]);
  if (!accountId) return null;
  return { accountId, day: m[2]!, sessionNo: Number(m[3]) };
}

/**
 * What the list asks of one account: posts, warmups, both or neither.
 *
 * Decision 6 (Garreth, 2026-09-19) hid a paused account entirely — it keeps
 * its phone and simply does no work. He narrowed it on 2026-09-23: an account
 * that has just moved onto a phone stays paused for three to five days while
 * it is warmed back up BY HAND, and those warmups are real work that belongs
 * on the list. So pausing still stops the POSTS, always, and it stops the
 * warmups only for an account set to Automated, whose sessions a script logs
 * and nobody on the phones is asked for.
 *
 * One function, because the list, the phone's own page, the dashboard card and
 * the bell's count all read the board this feeds, and the rule for a paused
 * account has to be the same in every one of them.
 */
export function workFor(account: {
  posting_paused: boolean | null;
  warmup_mode: string | null;
}): { posts: boolean; warmups: boolean } {
  if (account.posting_paused !== true) return { posts: true, warmups: true };
  return { posts: false, warmups: account.warmup_mode !== "script" };
}

/**
 * One account's two warmups for a day, as to-do items.
 *
 * Shared by the To-do list and the account's own page (PF-13), so the two can
 * never disagree about a session.
 *
 * BACK TO MANUAL (Garreth, 2026-09-28). An account switched from Automated to
 * Manual partway through the day simply reads as Manual from then on: its
 * warmups lose the robot and can be ticked, and any minutes the script had
 * already logged still count, because a session is a SUM over every row for
 * it, whoever wrote them. So a person picks up where the script left off.
 */
export function warmupItemsFor(
  account: { id: AccountId; warmup_mode: string | null; platform: string | null },
  sessions: WarmupSession[],
  runs: RunRow[],
  day: string,
  now: Date,
): TodoItem[] {
  const mine = sessions.filter((s) => s.accountId === account.id);
  const progress = progressToday(mine, sessionTargetMinutes(account.platform));
  const automated = account.warmup_mode === "script";

  return progress.map((p, i) => {
    const last = mine.filter((s) => s.sessionNo === p.sessionNo).at(-1);
    const run = runStateFor(runs, account.id, p.sessionNo, p.done, now);
    return {
      id: warmupItemId(account.id, day, p.sessionNo),
      kind: "warmup",
      label: WARMUP_LABEL[i] ?? `Warmup ${p.sessionNo}`,
      due: WARMUP_DUE[i] ?? "12:00",
      status: p.done ? "logged" : "todo",
      ...(p.done && last ? { doneAt: etTime(last.finishedAt ?? last.startedAt) } : {}),
      targetMinutes: p.target,
      loggedMinutes: p.minutes,
      // An Automated account's warmups stay on the list and cannot be
      // ticked, so a script that has stopped reads as work that never
      // completes (Garreth, 2026-09-22, overturning P4's original rule).
      ...(automated ? { automated: true } : {}),
      // Whatever the account is set to now: an account flipped back to
      // Manual mid-run still shows the run the script had under way.
      ...(run
        ? {
            run: {
              state: run.state,
              at: etTime(run.state === "running" ? run.startedAt : run.lastSeenAt),
            },
          }
        : {}),
    };
  });
}

interface RawAccount {
  id: AccountId;
  geelark_profile: string | null;
  username: string | null;
  display_name: string | null;
  character: string | null;
  platform: string | null;
  device_id: number | null;
  warmup_mode: string | null;
  posting_paused: boolean | null;
  mirrors_account_id: string | null;
}

interface RawDevice {
  id: number;
  name: string;
  model: string | null;
  is_active: boolean;
}

interface RawDelivery {
  id: number;
  content_type: string;
  source_id: string;
  account_id: AccountId;
  status: string;
  post_url: string | null;
  note: string | null;
  done_at: string | null;
  created_at: string;
  due_at: string;
}

interface RawUnified {
  content_type: string;
  content_id: string;
  posting_date: string | null;
  posting_time: string | null;
  media_url: string | null;
  media_urls: string[] | null;
  caption: string | null;
  music_label: string | null;
}

/** The New York calendar date of an instant, as YYYY-MM-DD. */
function etDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
}

/** "HH:MM" in New York, for the due time a row shows. */
function etTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

/** "Wed, Dec 23" in New York. */
function etDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

/**
 * What a post still without its link is found by: "Due Wed, Dec 23, 11:30 ·
 * Marked posted 17:30". The second day is only spelled out when it is a
 * different one. "Marked", because the tick is not always when it went up.
 */
function findBy(row: RawDelivery, due: string): string {
  const parts = [`Due ${etDate(row.due_at)}, ${due}`];
  if (row.done_at) {
    const sameDay = etDay(row.done_at) === etDay(row.due_at);
    parts.push(`Marked ${row.status} ${sameDay ? "" : `${etDate(row.done_at)}, `}${etTime(row.done_at)}`);
  }
  return parts.join(" · ");
}

/** How a delivery row reads on the list. `postedNoLink` is not a status in the
 *  database: it is `posted` with no link two days after it was ticked, which
 *  means the robots did not find it — done, but still owing the thing
 *  attribution needs. A scheduled post still without its link two days after
 *  it was due reads the same way. */
/** A posted row's link, for the Linked pill. Only a web address: a caption
 *  has been pasted into the link box before (changelog 2026-10-30), and that
 *  must not become something to click. */
function linkOf(row: RawDelivery): string | null {
  const url = row.post_url?.trim();
  return row.status === "posted" && url && /^https?:\/\//i.test(url) ? url : null;
}

function statusOf(row: RawDelivery, now: Date, daysOff: readonly number[]): TodoItemStatus {
  if (row.status === "posted") {
    if (row.post_url) return "posted";
    return linkLate(row.done_at ?? row.due_at, now, daysOff) ? "postedNoLink" : "posted";
  }
  if (row.status === "scheduled") return linkLate(row.due_at, now, daysOff) ? "postedNoLink" : "scheduled";
  if (row.status === "failed") return "failed";
  if (row.status === "skipped") return "skipped";
  return "todo";
}

export interface TodoPost {
  /** The delivery row, which is what a tick writes back to. Absent on a
   *  story, which is ticked by `storyId` instead. */
  deliveryId?: number;
  /** A Story/Highlight's row (story_highlight_posts.content_id). */
  storyId?: string;
  /** A hand warm-up task's row (hand_warmup_tasks.id). */
  handTaskId?: number;
  /** A reply task's comment set (comment_sets.id, Comment Strategy CS-08). */
  replySetId?: string;
  /** An approve task's comment set (comment_sets.id, Comment Strategy). */
  approveSetId?: string;
  /** A reply video's row (comment_reply_posts.id, Comment Strategy CS-10). */
  replyVideoId?: number;
  caption: string | null;
  /** Everything there is to download: one video, or a carousel's slides. */
  media: string[];
  /** The song picked for the post, "Artist - Title". The robot attaches it
   *  when it posts to TikTok; posting by hand, the person has to add it
   *  (Garreth, 2026-10-01). Null where the lane picks none. */
  song: string | null;
  /** The comment she posts under the video once it is up, and pins: the rest
   *  of the story on a Thursday Story (Garreth, 2026-12-14), her own story on
   *  a Girl to Girl (2026-12-29). Only the lanes in
   *  `FIRST_COMMENT` have one. */
  comment?: string | null;
}

/** What the screens need beyond the item itself: the caption to copy and the
 *  media to fetch, keyed by item id so the row can offer both without the
 *  board carrying captions through every component. */
export type TodoExtras = Record<string, TodoPost>;

export interface TodoBoard {
  devices: TodoDevice[];
  extras: TodoExtras;
  /** True when there are no phones at all, which the empty state words
   *  differently from a phone with nothing due. */
  noPhones: boolean;
  /** Set when the day shown is a day off ("Sunday"): nothing is asked for,
   *  and the empty state says why rather than "Nothing due". */
  dayOff?: string;
}

/**
 * Read one day's work, `dayOffset` days from today (0 is today, -1 yesterday).
 *
 * `only.deviceId` narrows the read to one phone, for that phone's own page
 * (P5). It is the same list, read by the same rules, with the phones and
 * accounts it starts from filtered to one — so a phone's page and the To-do
 * page can never disagree about what that phone owes.
 */
export async function getTodoBoard(
  dayOffset = 0,
  now?: Date,
  only: { deviceId?: number } = {},
): Promise<TodoBoard> {
  // A caller that names the clock (the tests) reads live. Everyone else reads
  // one copy a minute per day and phone (2026-10-09): the home page, the
  // To-do page, a phone's page and the bell all asked for the same list, each
  // with its own round of reads, and the database stalled under the pile.
  if (now) return readTodoBoard(dayOffset, now, only);
  const day = etDay(dayRangeET(dayOffset, new Date()).from.toISOString());
  const key = `${TODO_TAG}:${day}:${dayOffset}:${only.deviceId ?? "all"}`;
  const read = cachedFetcher(key, TTL.supabase, () => readTodoBoard(dayOffset, new Date(), only), { tags: [TODO_TAG] });
  return (await read()).data;
}

async function readTodoBoard(dayOffset: number, now: Date, only: { deviceId?: number }): Promise<TodoBoard> {
  const { from, to } = dayRangeET(dayOffset, now);
  const day = etDay(from.toISOString());

  const onePhone = only.deviceId !== undefined;
  const [devices, accounts, daysOff] = await Promise.all([
    sbRest<RawDevice[]>(
      "devices?select=id,name,model,is_active&order=name.asc" +
        (onePhone ? `&id=eq.${only.deviceId}` : ""),
    ),
    sbRest<RawAccount[]>(
      `accounts?select=${ACCOUNT_ID_COL},geelark_profile,username,display_name,character,platform,device_id,` +
        "warmup_mode,posting_paused,mirrors_account_id:mirrors_account_id::text&is_active=eq.true&order=id.asc" +
        (onePhone ? `&device_id=eq.${only.deviceId}` : "&device_id=not.is.null"),
    ),
    getDaysOff(),
  ]);
  // Nothing is asked for on a day off (2026-10-16). Finished posts still show
  // on the day they were finished, and a ban's clean-up still shows: it is not
  // warmup or posting, and a banned account's sign-out cannot wait a day.
  const off = isDayOff(day, daysOff);
  // So a post's row can be named rather than showing its content_type slug.
  // Loaded once per process, not once per read.
  await loadContentLabels();

  if (devices.length === 0) {
    return { devices: [], extras: {}, noPhones: true };
  }

  // An Automated account the app warned on this day rests from the robot
  // for the rest of it (Amine plan R3, warmup-rest.ts): Manual for the day,
  // so its warmups are a person's to do and can be ticked, as for an
  // account switched to Manual mid-day (Garreth, 2026-09-28).
  const automatedIds = accounts.filter((a) => a.warmup_mode === "script").map((a) => a.id);
  // An Automated account whose phone's internet connection was not American
  // at its newest warmup today (Garreth, 2026-11-18; warmup-connection.ts).
  // Today's list only, like Overdue: it is about the phone now, and a day
  // stepped back to or ahead has nothing to fix.
  const [resting, connection] = await Promise.all([
    getRestedOnDay(dayOffset, now, automatedIds),
    dayOffset === 0 && !off ? getConnectionWarningsToday(now, automatedIds) : new Map<AccountId, string>(),
  ]);
  for (const a of accounts) a.warmup_mode = warmupModeForDay(a.warmup_mode, resting.has(a.id));

  // Decision 6 as it now stands (Garreth, 2026-09-23): a paused account is
  // given no posts, but one warmed by hand keeps its warmups. An account with
  // nothing asked of it is left off the list altogether.
  const working = accounts.filter((a) => workFor(a).posts || workFor(a).warmups);
  const posting = new Map(working.filter((a) => workFor(a).posts).map((a) => [a.id, a]));

  // A ban's clean-up is read without a fallback, unlike the warmups: a list
  // that quietly dropped a banned account's sign-out would look finished when
  // it is not, and a list that says it could not load is the honest failure.
  // A Facebook account that cross-posts its Instagram twin shows the twin's
  // stories (Garreth, 2026-12-04), so the twins' stories are read too.
  const storyOwners = [
    ...new Set([...posting.values()].flatMap((a) => [a.id, ...(a.mirrors_account_id ? [a.mirrors_account_id] : [])])),
  ];
  const [deliveries, sessions, cleanups, runs, stories, handTasks, replies, approvals, replyVideos] = await Promise.all([
    readDeliveries([...posting.keys()], from),
    getSessionsOnDay({}, dayOffset, now).catch(() => [] as WarmupSession[]),
    getCleanupsByDevice(from, to),
    // The script's Running record (PF-13). Falls back to none, like the
    // warmups: without it the items still read correctly, only unmarked.
    getRunsOnDay(dayOffset, now).catch(() => [] as RunRow[]),
    // Stories are extra: a list without them is still the day's work.
    readStoriesForBoard(storyOwners, from).catch(() => [] as StoryRow[]),
    // Hand warm-up tasks (Garreth, 2026-12-06): extra too, like stories.
    readHandTasksForBoard(
      working.map((a) => a.id),
      from,
    ).catch(() => [] as HandTaskRow[]),
    // Replies to planted comments (Comment Strategy CS-08): extra, like stories.
    // Only today's list: an open one stays there until it is ticked.
    dayOffset === 0 ? readRepliesForBoard(from.toISOString()).catch(() => [] as ReplyRow[]) : Promise.resolve([] as ReplyRow[]),
    // Comments to approve before they are bought (Comment Strategy): today only.
    dayOffset === 0 ? readApprovalsForBoard(from.toISOString(), now).catch(() => [] as ApprovalRow[]) : Promise.resolve([] as ApprovalRow[]),
    // Videos answering a planted comment (CS-10): today only, open until ticked.
    dayOffset === 0 ? readReplyVideosForBoard(from.toISOString()).catch(() => [] as ReplyVideoRow[]) : Promise.resolve([] as ReplyVideoRow[]),
  ]);

  // Only the content rows we actually need, one request, keyed for the join.
  const [unified, comments] = await Promise.all([readUnified(deliveries), readFirstComments(deliveries)]);

  const extras: TodoExtras = {};
  const itemsByAccount = new Map<AccountId, TodoItem[]>();

  for (const row of deliveries) {
    const account = posting.get(row.account_id);
    if (!account) continue;

    const content = unified.get(`${row.content_type}\u0000${row.source_id}`);
    // THE DAY A POST BELONGS TO IS THE DAY IT IS DUE, which the delivery
    // row's own `due_at` records. Not the content row's `posting_date`: that
    // is the scheduler's plan, and a content row written months ago still
    // carries the date it was planned for — so reading the day from there hid
    // a post from the very list it had just been handed to. The TIME still
    // comes from the plan, because that is the hour it should go out at.
    //
    // Until 2026-10-27 this was `created_at`, the moment it was handed out,
    // which was always the morning of its day. The scheduler now plans three
    // days at a time and the Posting Agent hands all three out at once, so
    // Thursday's post exists on Tuesday and has to wait for Thursday's list.
    const postDay = etDay(row.due_at);
    const status = statusOf(row, now, daysOff);
    const scheduled = row.status === "scheduled";
    const owesLink = row.status === "posted" && status === "postedNoLink";
    const finished = !scheduled && !owesLink && status !== "todo";

    // WHICH DAY THIS POST BELONGS TO.
    //
    // A FINISHED one belongs to the day it was FINISHED, not the day it was
    // handed out. That matters for a post carried over from Monday and ticked
    // off on Wednesday: it has to stay on Wednesday's list, struck through
    // with the time, for the rest of that day — "a finished item stays" (P2).
    // Reading its day from the hand-out date instead made it vanish from the
    // list the instant it was ticked, which reads exactly like a save that
    // did not work.
    //
    // An OPEN one belongs to the day it was handed out and carries over from
    // there for three days, then stops (decision 5, Garreth 2026-09-19). A
    // failed post never carries over at all, because failed is finished —
    // it is dumped (Garreth, 2026-09-22).
    if (finished) {
      if (!row.done_at || etDay(row.done_at) !== day) continue;
    } else if (scheduled) {
      // A SCHEDULED post stays on the day it is due, however early it was
      // scheduled — Thursday's post scheduled on Tuesday is Thursday's work.
      // After that it moves to today's list and stays there until its link
      // is added, with no three-day limit: the link is the one thing still
      // owed, and a post that dropped off the list would never get it.
      if (postDay > day) continue;
      if (postDay !== day && (dayOffset !== 0 || off)) continue;
    } else if (owesLink) {
      // A posted one the robots never found a link for. It is two days past
      // the day it was ticked, so it moves to today's list the way a
      // scheduled post does, and stays until the link is added.
      const doneDay = etDay(row.done_at ?? row.due_at);
      if (doneDay > day) continue;
      if (doneDay !== day && (dayOffset !== 0 || off)) continue;
    } else {
      // On a day off it waits for the next working day (2026-10-16).
      if (off) continue;
      if (postDay > day) continue; // not yet its day
      // A day AHEAD shows only its own posts (2026-11-11). Carry-over is
      // about what is still owed, which is only known once that day comes.
      // Showing today's open posts on tomorrow's list made them look like a
      // second batch, which then "vanished" from tomorrow when they were
      // ticked off today. If one is still open tomorrow, it carries over then.
      if (postDay !== day && dayOffset > 0) continue;
      // Working days: Saturday's post on Monday has used one, not two.
      if (postDay !== day && workingDaysBetween(postDay, day, daysOff) > CARRY_OVER_DAYS) continue;
    }

    // Overdue is about NOW, so only today's list says it (P12). A day stepped
    // back to is a record of that day, and a day ahead has nothing late yet.
    // A scheduled post is never overdue: it went out on time.
    const open = row.status === "queued";
    const waited = open && dayOffset === 0 ? overdueFor(row.due_at, now, daysOff) : null;
    const lastDay =
      open &&
      dayOffset === 0 &&
      postDay !== day &&
      workingDaysBetween(postDay, day, daysOff) === CARRY_OVER_DAYS;

    const id = `d${row.id}`;
    const due = content?.posting_time?.slice(0, 5) ?? etTime(row.due_at);
    const item: TodoItem = {
      id,
      kind: "post",
      label: content ? labelFor(row.content_type) : row.content_type,
      due,
      status,
      // In words, as the approved design reads ("Due yesterday", "Due 3 days
      // ago"), not the raw date the row stores.
      ...(postDay !== day ? { carriedOverFrom: daysAgo(daysBetween(postDay, day)) } : {}),
      ...(waited ? { overdueFor: waited } : {}),
      ...(lastDay ? { lastDay: true } : {}),
      ...(row.done_at ? { doneAt: etTime(row.done_at) } : {}),
      ...(row.note ? { reason: row.note } : {}),
      ...(linkOf(row) ? { postUrl: linkOf(row)! } : {}),
      ...(scheduled || owesLink ? { findBy: findBy(row, due) } : {}),
      // Nothing to download means the render has not landed, and the button
      // cannot work — which the row says rather than offering a dead press.
      videoReady: (content?.media_urls?.length ?? 0) > 0 || Boolean(content?.media_url),
    };
    push(itemsByAccount, row.account_id, item);
    extras[id] = {
      deliveryId: row.id,
      caption: content?.caption ?? null,
      media: content?.media_urls?.length ? content.media_urls : content?.media_url ? [content.media_url] : [],
      song: content?.music_label?.trim() || null,
      comment: comments.get(`${row.content_type}\u0000${row.source_id}`) ?? null,
    };
  }

  // Story/Highlight cards (Character 6). Its own rows, never post_deliveries,
  // so they never count as posts. An account shows its own stories and, if it
  // is a Facebook account cross-posting its Instagram twin, the twin's: one
  // row, so a tick on either card is the same tick. No Overdue: stories are
  // optional (Garreth, 2026-12-04).
  for (const account of posting.values()) {
    const owners = new Set([account.id, ...(account.mirrors_account_id ? [account.mirrors_account_id] : [])]);
    for (const row of stories) {
      if (!row.account_id || !owners.has(row.account_id) || !row.due_date) continue;
      const item = storyItem(row, account.id, day, dayOffset, off, daysOff);
      if (!item) continue;
      push(itemsByAccount, account.id, item);
      extras[item.id] = { storyId: row.content_id, caption: null, media: [row.media_url], song: null };
    }
  }

  // Hand warm-up tasks: a few minutes of real activity on an account the
  // health verdict has flagged, over several days (hand-warmup-rules.ts).
  // Their own rows, never post_deliveries or warmup_sessions.
  for (const account of working) {
    const platform = toPlatform(account.platform);
    if (platform !== "instagram" && platform !== "facebook") continue;
    for (const row of handTasks) {
      if (row.account_id !== account.id) continue;
      const item = handItem(row, platform, day, dayOffset, off);
      if (!item) continue;
      push(itemsByAccount, account.id, item);
      extras[item.id] = { handTaskId: row.id, caption: null, media: [], song: null };
    }
  }

  // Her reply to the planted comment under a picked post (Comment Strategy
  // CS-08): on the account that posted it, whatever its posting state.
  for (const row of replies) {
    if (!accounts.some((a) => a.id === row.accountId)) continue;
    const item = replyItem(row, etTime);
    push(itemsByAccount, row.accountId, item);
    extras[item.id] = { replySetId: row.setId, caption: null, media: [], song: null };
  }
  // A picked post's comments, bought only once she approves them.
  for (const row of approvals) {
    if (!accounts.some((a) => a.id === row.accountId)) continue;
    const item = approvalItem(row, etTime);
    push(itemsByAccount, row.accountId, item);
    extras[item.id] = { approveSetId: row.setId, caption: null, media: [], song: null };
  }
  // The video answering a planted comment, once its lane has made it (CS-10).
  for (const row of replyVideos) {
    if (!accounts.some((a) => a.id === row.accountId)) continue;
    const item = replyVideoItem(row, etTime);
    push(itemsByAccount, row.accountId, item);
    extras[item.id] = { replyVideoId: row.id, caption: row.caption, media: row.media, song: row.song };
  }

  // The two warmups every account owes that day, worked out from what was
  // logged rather than stored as rows of their own. None on a day off.
  for (const account of working) {
    if (off || !workFor(account).warmups) continue;
    const mine = sessions.filter((s) => s.accountId === account.id);
    const warning = connection.get(account.id);
    for (const item of warmupItemsFor(account, mine, runs, day, now)) {
      // Only on a warmup still to do: a finished one is not held up by it.
      push(itemsByAccount, account.id, warning && item.status === "todo" ? { ...item, connectionWarning: warning } : item);
    }
  }

  // The 7-day warmup plan's Go live (2026-12-16): today's list only, and not
  // on a day off, like Overdue. A paused Automated account has nothing else on
  // the list, so it is shown for this alone. Extra, like stories: a list
  // without it is still the day's work.
  const goLive =
    dayOffset === 0 && !off
      ? await readGoLiveItems(accounts, now).catch(() => new Map<AccountId, TodoItem>())
      : new Map<AccountId, TodoItem>();
  for (const [id, item] of goLive) push(itemsByAccount, id, item);
  const shown = accounts.filter((a) => working.includes(a) || goLive.has(a.id) || itemsByAccount.has(a.id));

  const board = devices.map<TodoDevice>((d) => ({
    id: String(d.id),
    name: d.name,
    ...(d.model ? { model: d.model } : {}),
    isActive: d.is_active,
    accounts: shown
      .filter((a) => a.device_id === d.id)
      .map<TodoAccount>((a) => ({
        id: a.id,
        ...(a.geelark_profile ? { profile: a.geelark_profile } : {}),
        ...(a.username?.trim() ? { profileUrl: platformProfileUrl(toPlatform(a.platform), a.username)! } : {}),
        handle: handleLabel(toPlatform(a.platform), a.username, a.display_name) ?? a.geelark_profile ?? `Account ${a.id}`,
        platform: toPlatform(a.platform),
        character: a.character ?? "—",
        items: itemsByAccount.get(a.id) ?? [],
      })),
    // The clean-up after a ban on this phone (PF-11). The banned account is
    // retired, so it is not among `accounts` above; its steps stand alone.
    ...(cleanups.has(d.id) ? { cleanups: cleanups.get(d.id) } : {}),
  }));

  return { devices: board, extras, noPhones: false, ...(off ? { dayOff: DAY_NAMES[weekdayOf(day)] } : {}) };
}

/**
 * One story as a To-do item, or null when it does not belong on this day.
 * The same day rules as a post: a posted one stays on the day it was posted;
 * an open one shows on its day and carries over for three working days, and
 * a day ahead shows only its own.
 */
function storyItem(
  row: StoryRow,
  accountId: AccountId,
  day: string,
  dayOffset: number,
  off: boolean,
  daysOff: readonly number[],
): TodoItem | null {
  const dueDay = row.due_date!;
  const posted = row.posting_status === "posted";
  if (posted) {
    if (!row.posted_at || etDay(row.posted_at) !== day) return null;
  } else {
    if (off || dueDay > day) return null;
    if (dueDay !== day && dayOffset > 0) return null;
    if (dueDay !== day && workingDaysBetween(dueDay, day, daysOff) > CARRY_OVER_DAYS) return null;
  }
  return {
    id: `h${accountId}-${row.content_id}`,
    kind: "story",
    label: STORY_LABEL,
    due: STORY_DUE,
    status: posted ? "posted" : "todo",
    highlight: highlightFor(row.category),
    ...(dueDay !== day ? { carriedOverFrom: daysAgo(daysBetween(dueDay, day)) } : {}),
    ...(posted && row.posted_at ? { doneAt: etTime(row.posted_at) } : {}),
  };
}

const HAND_TONE = { views_dropped: "danger", watch: "warn", auto_hold: "warn", warmup_overdue: "gray" } as const;

/**
 * One hand warm-up task as a To-do item, or null when it does not belong on
 * this day. A ticked one stays on the day it was ticked; an open one shows on
 * its day and rolls over to every later day until it is ticked (Garreth,
 * 2026-12-06); a day ahead shows only its own.
 */
function handItem(
  row: HandTaskRow,
  platform: HandPlatform,
  day: string,
  dayOffset: number,
  off: boolean,
): TodoItem | null {
  const dueDay = row.due_date;
  const ticked = row.status === "done" || row.status === "skipped";
  if (ticked) {
    if (!row.done_at || etDay(row.done_at) !== day) return null;
  } else {
    if (off || dueDay > day) return null;
    if (dueDay !== day && dayOffset > 0) return null;
  }
  const reason = row.run?.reason ?? "warmup_overdue";
  const hint = taskHint(row.action, platform);
  return {
    id: `hw${row.id}`,
    kind: "hand",
    label: taskText(row.action, platform, row.creator_handle),
    due: HAND_DUE,
    status: row.status === "done" ? "logged" : row.status === "skipped" ? "skipped" : "todo",
    handRun: {
      label: REASON_LABEL[reason],
      line: reasonLine(reason, row.run?.evidence?.days_since_warmup ?? null),
      day: `Day ${row.day_no} of ${row.run?.days_planned ?? row.day_no}`,
      tone: HAND_TONE[reason],
    },
    ...(hint ? { hint } : {}),
    ...(row.creator_handle ? { profileUrl: creatorUrl(platform, row.creator_handle) } : {}),
    ...(dueDay !== day ? { carriedOverFrom: daysAgo(daysBetween(dueDay, day)) } : {}),
    ...(ticked && row.done_at ? { doneAt: etTime(row.done_at) } : {}),
  };
}

function push<K, T>(map: Map<K, T[]>, key: K, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** "yesterday", "2 days ago": how far back a carried-over post was due. */
function daysAgo(days: number): string {
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Whole days between two YYYY-MM-DD dates. Both are already New York dates,
 *  so they are compared as calendar dates and never as instants. */
function daysBetween(from: string, to: string): number {
  const a = Date.UTC(...(from.split("-").map(Number) as [number, number, number]));
  const b = Date.UTC(...(to.split("-").map(Number) as [number, number, number]));
  return Math.round((b - a) / 86_400_000);
}

/**
 * The deliveries that could possibly belong to this day: everything still
 * open or scheduled, plus everything finished since the start of it. Open and
 * scheduled rows are read without a date bound because a carried-over post was
 * handed out days ago; the carry-over window is applied per row above, where
 * the content's own day is known. The last read leaves scheduled rows out,
 * so none is read twice.
 *
 * Posted rows still without a link are read without a date bound too: one the
 * robots never found has to stay in sight until its link is added. Ticked
 * today, the same row also comes back from the finished read, so it is kept
 * once.
 */
async function readDeliveries(accountIds: AccountId[], from: Date): Promise<RawDelivery[]> {
  if (accountIds.length === 0) return [];
  const cols = `id,content_type,source_id,${ACCOUNT_FK_COL},status,post_url,note,done_at,created_at,due_at`;
  const inList = `(${accountIds.join(",")})`;
  const [open, owing, done] = await Promise.all([
    sbRest<RawDelivery[]>(
      `post_deliveries?select=${cols}&account_id=in.${inList}&status=in.(queued,scheduled)&order=created_at.asc`,
    ),
    sbRest<RawDelivery[]>(
      `post_deliveries?select=${cols}&account_id=in.${inList}&status=eq.posted&post_url=is.null&order=created_at.asc`,
    ),
    sbRest<RawDelivery[]>(
      `post_deliveries?select=${cols}&account_id=in.${inList}` +
        `&done_at=gte.${from.toISOString()}&status=neq.scheduled&order=created_at.asc`,
    ),
  ]);
  const seen = new Set(owing.map((r) => r.id));
  return [...open, ...owing, ...done.filter((r) => !seen.has(r.id))];
}

/** The content rows behind those deliveries, in one request per content type. */
async function readUnified(deliveries: RawDelivery[]): Promise<Map<string, RawUnified>> {
  const out = new Map<string, RawUnified>();
  if (deliveries.length === 0) return out;

  const ids = [...new Set(deliveries.map((d) => d.source_id))];
  const cols = "content_type,content_id,posting_date,posting_time,media_url,media_urls,caption,music_label";
  const quoted = ids.map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",");
  let rows: RawUnified[] = [];
  try {
    rows = await sbRest<RawUnified[]>(
      `unified_posts?select=${cols}&content_id=in.(${encodeURIComponent(quoted)})`,
    );
  } catch {
    // A to-do list with no captions is still a usable to-do list; one that
    // fails to load is not. The rows fall back to their content type as a
    // label and offer nothing to copy.
    return out;
  }
  for (const r of rows) out.set(`${r.content_type}\u0000${r.content_id}`, r);
  return out;
}

/**
 * The lanes whose post is not finished until a comment goes under it, and
 * where that comment is kept. `unified_posts` has no column for it, so it is
 * read from the lane's own table. A new lane with a comment of its own is one
 * line here.
 */
const FIRST_COMMENT: Record<string, { table: string; column: string }> = {
  thursday_story_video: { table: "thursday_story_video", column: "pinned_comment" },
  girl_to_girl_video: { table: "girl_to_girl_video", column: "pinned_comment" },
};

/** content type + content id → the comment to post under it. */
async function readFirstComments(deliveries: RawDelivery[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const [contentType, source] of Object.entries(FIRST_COMMENT)) {
    const ids = [...new Set(deliveries.filter((d) => d.content_type === contentType).map((d) => d.source_id))];
    if (ids.length === 0) continue;
    const quoted = ids.map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",");
    try {
      const rows = await sbRest<Record<string, string | null>[]>(
        `${source.table}?select=content_id,${source.column}&content_id=in.(${encodeURIComponent(quoted)})`,
      );
      for (const r of rows) {
        const text = r[source.column]?.trim();
        if (r.content_id && text) out.set(`${contentType}\u0000${r.content_id}`, text);
      }
    } catch {
      // Like the captions: the list still loads, it only has no comment to show.
    }
  }
  return out;
}

/** Display names for content types, read once and kept for the process. The
 *  registry is small and changes when somebody adds a content type, which is
 *  not something a to-do list needs to notice within the minute. */
let labels: Map<string, string> | null = null;

export async function loadContentLabels(): Promise<void> {
  if (labels) return;
  try {
    const rows = await sbRest<{ content_type: string; display_name: string | null }[]>(
      "content_type_registry?select=content_type,display_name",
    );
    labels = new Map(rows.map((r) => [r.content_type, r.display_name ?? r.content_type]));
  } catch {
    labels = new Map();
  }
}

/** The same names, for a reader outside this file (the Posting card). */
export async function contentLabels(): Promise<ReadonlyMap<string, string>> {
  await loadContentLabels();
  return labels ?? new Map();
}

function labelFor(contentType: string): string {
  return labels?.get(contentType) ?? contentType;
}
