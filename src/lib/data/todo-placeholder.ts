import type { Platform } from "@/lib/platform";
import type { TodoExtras } from "@/lib/data/todo";

/**
 * PLACEHOLDER DATA FOR THE P1 AND P2 DESIGN REVIEW — NOT LIVE DATA.
 *
 * Design tickets P1 (the dashboard card) and P2 (the full page) in
 * `docs/PHONE-FARM-DESIGN-TICKETS.md`. The real list comes from
 * `post_deliveries` (PF-05) read by PF-07, and neither exists yet: no phone has
 * been registered, no account has been moved to Physical, and the fleet is
 * paused. So there is nothing real to draw with, and the rule for a design
 * ticket is placeholder data anyway — invented phones, "Character 2", made-up
 * handles.
 *
 * The shapes below are deliberately the shapes PF-05 will hand back, so
 * swapping this file out for a query is a small change and not a redraw.
 *
 * DELETE THIS FILE when PF-07 lands.
 */

/** A post to make by hand, a warmup session to run, or a Story/Highlight
 *  (Character 6, 2026-12-04): an everyday story posted by hand and added to
 *  the account's highlights, never counted as a post. */
/**
 * `golive`: an account on the 7-day warmup plan that is due to go live
 * (2026-12-16), or that went live today and needs its Facebook mirror
 * (2026-12-17). Not ticked; it has its own Go live button, or, while it is
 * waiting for its 10th finished warmup, only says how many it has.
 */
/**
 * `reply`: her reply to the planted comment under a picked post (Comment
 * Strategy CS-08, 2026-12-21): the comment to find and the reply to paste.
 * `approve`: a picked post's comments, bought only once she approves them
 * (Garreth, 2026-12-21).
 */
export type TodoItemKind = "post" | "warmup" | "story" | "hand" | "golive" | "reply" | "approve";

/**
 * Every status a to-do item can be in (decision 7, Garreth 2026-09-19).
 *
 * `posted` and `postedNoLink` are the two that must be easy to tell apart at a
 * glance: a post can be marked done before its link is pasted, and the link is
 * the thing that closes the long-open attribution gap, so an item still owing
 * one is not finished.
 *
 * `scheduled` is a post set to go out later inside the platform itself
 * (Garreth, 2026-10-28): done on time, so never Overdue, and not finished
 * either, because its link is still to come.
 */
export type TodoItemStatus = "todo" | "scheduled" | "posted" | "postedNoLink" | "logged" | "failed" | "skipped";

export type TodoItem = {
  id: string;
  kind: TodoItemKind;
  /** The content type for a post; which of the day's two sessions for a warmup. */
  label: string;
  /** Due time, already in the phone's own timezone. */
  due: string;
  status: TodoItemStatus;
  /** The day it was originally due, when it did not get finished then (decision 5). */
  carriedOverFrom?: string;
  /**
   * How long an open post has waited, once it has waited long enough for the
   * bell to call it overdue ("26 h", "3 days"). Absent means not overdue.
   * The same 24-hour rule as the bell's overdue item (PF-12), so the list and
   * the bell never disagree about the same post (P12, Garreth 2026-09-23).
   */
  overdueFor?: string;
  /** Its third and last day on the list: tomorrow it drops off (decision 5). */
  lastDay?: boolean;
  /** When it was finished, for the line a finished item leaves behind. */
  doneAt?: string;
  /** Why a failed item failed. */
  reason?: string;
  /** Posts only: the live post's link, once it has one, whether pasted or
   *  attached by the robots (autolink). Shown as the Linked pill, which opens
   *  it (asked for 2026-11-04). Only ever a web address. */
  postUrl?: string;
  /**
   * Posts still without their link: when it was due and when it was marked
   * posted or scheduled, with the days, so the post can be found on the
   * account and its link copied (asked for 2026-12-29). Both, because a post
   * is sometimes ticked days after it went up.
   */
  findBy?: string;
  /** Warmups only: the minutes that make the session done, and what is logged
   *  so far. A session logged short stays open and shows how far it got
   *  (done from 8 minutes since 2026-12-23, 5 on TikTok; it was 15). */
  targetMinutes?: number;
  loggedMinutes?: number;
  /** Posts only: false when the video has not rendered, so Download cannot work. */
  videoReady?: boolean;
  /** Stories only: the highlight it is added to after posting ("Food"). */
  highlight?: string;
  /**
   * Hand warm-up tasks only (Garreth, 2026-12-06): why the account is on the
   * list in Yurie's words ("Views dropped"), the sentence under it, and how
   * far through its run it is ("Day 2 of 5").
   */
  handRun?: { label: string; line: string; day: string; tone: "danger" | "warn" | "gray" };
  /**
   * Go-live items only (7-day warmup plan): the account to go live, and
   * whether it may yet. `ready` false = due, but fewer than `needed` warmups
   * finished, so the row only says how many it has. `live` = it went live
   * today (by itself or by the button): the row asks for its Facebook mirror.
   */
  goLive?: { profile: string; ready: boolean; live?: boolean; finished: number; needed: number; dueOn: string };
  /** Reply tasks only: the comment to find under the post, the reply to paste
   *  under it, and the post. `video`: the reply is a video posted with "reply
   *  with video" on that comment (CS-10), and `text` is its caption. */
  reply?: { comment: string; text: string; postUrl: string | null; video?: boolean };
  /** Approve tasks only: the comments that would be bought, in order, her
   *  reply included (she posts that one herself later), and the post. */
  approve?: { comments: { kind: string; text: string }[]; postUrl: string | null };
  /** Hand warm-up tasks only: a line of advice under the task. */
  hint?: string;
  /** Hand warm-up tasks only: the creator's profile, opened from the row. */
  profileUrl?: string;
  /**
   * Warmups on an account set to Automated (P4). They stay on the list so the
   * day can be read in one place — and so a script that has stopped running
   * shows up as an item nobody can finish, rather than as silence (Garreth,
   * 2026-09-22). Nobody can tick one.
   */
  automated?: boolean;
  /**
   * Warmups only: what the script is doing about this session (PF-13).
   * `running` while its check-ins are fresh, with the time it started;
   * `stopped` when they went quiet without the run being closed, with the
   * last time it was heard from. Absent when no run is open.
   */
  run?: { state: "running" | "stopped"; at: string };
  /**
   * Warmups only, today only: the robot did not start because the phone's
   * internet connection was not American at the account's newest warmup
   * today, e.g. "Phone's connection is not American (PH) at 2:14 AM: check
   * the phone's proxy" (Garreth, 2026-11-18; warmup-connection.ts). Gone once
   * a later warmup reports anything else.
   */
  connectionWarning?: string;
};

export type TodoAccount = {
  id: string;
  /** "Profile 21": what a note about this account is filed under. Absent on
   *  the design states, which then offer no "Add a note". */
  profile?: string;
  /** Its public page, opened from a post that needs its link (2026-12-29).
   *  Absent when the account has no username yet. */
  profileUrl?: string;
  handle: string;
  platform: Platform;
  character: string;
  items: TodoItem[];
};

export type TodoDevice = {
  id: string;
  name: string;
  model?: string;
  /** A phone switched off still owes its work; the list has to say so. */
  isActive: boolean;
  accounts: TodoAccount[];
  /** Banned accounts on this phone whose clean-up is not finished (P8). */
  cleanups?: BanCleanup[];
};

/**
 * One step of the clean-up after a ban on a real phone (P8, PF-11).
 *
 * On Cloud the Post-Ban robot does all of this; on a real phone a person does
 * the phone half. Releasing the queued posts is NOT a step: the app does it
 * the moment the account is retired (Garreth, 2026-09-23), so it is not on
 * the checklist at all.
 *
 * Retiring the proxy is a step ONLY when the banned account was the last one
 * on the phone. While others remain they still use it, so there is nothing to
 * do and the checklist does not mention it (Garreth, 2026-09-23).
 */
export type BanStep = {
  id: string;
  kind: "signOut" | "number" | "proxy";
  label: string;
  /** What the step is about: the phone, the number, the proxy address. */
  detail?: string;
  done: boolean;
  doneAt?: string;
};

export type BanCleanup = {
  accountId: string;
  handle: string;
  platform: Platform;
  steps: BanStep[];
};

/** The steps a person has to tick. */
export function cleanupSteps(c: BanCleanup): BanStep[] {
  return c.steps;
}

export function isCleanupDone(c: BanCleanup): boolean {
  return cleanupSteps(c).every((st) => st.done);
}

/**
 * The states P1 and P2 have to be judged in. Live data will only ever produce
 * one of them at a time; the dashboard and the page pick one with `?todo=`.
 */
export type TodoState = "work" | "done" | "empty" | "noPhones" | "phoneOff" | "stress" | "ban";

export const TODO_STATES: TodoState[] = [
  "work",
  "done",
  "empty",
  "noPhones",
  "phoneOff",
  "stress",
  "ban",
];

export function parseTodoState(raw: string | string[] | undefined): TodoState {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (TODO_STATES as string[]).includes(v ?? "") ? (v as TodoState) : "work";
}

/**
 * Which day is being looked at, as a number of days from today (Garreth,
 * 2026-09-22: a "Today" label with arrows either side, rather than a
 * Today / Tomorrow switch, because the list should step to any day).
 */
export type TodoDay = number;

export function parseTodoDay(raw: string | string[] | undefined): TodoDay {
  const v = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isFinite(v) ? Math.trunc(v) : 0;
}

/**
 * What the day reads as. Plain words rather than a date: a date would have to
 * be built from the clock, and the two days either side of today are the only
 * ones anybody steps to in practice.
 */
export function todoDayLabel(day: TodoDay): string {
  if (day === 0) return "Today";
  if (day === -1) return "Yesterday";
  if (day === 1) return "Tomorrow";
  return day > 0 ? `In ${day} days` : `${-day} days ago`;
}

const WARMUP_TARGET = 8;

/** An ordinary working morning: one phone part-done, one finished, one behind. */
const WORK: TodoDevice[] = [
  {
    id: "d1",
    name: "iPhone 1",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a1",
        profileUrl: "https://www.tiktok.com/",
        handle: "@character2.daily",
        platform: "tiktok",
        character: "Character 2",
        items: [
          {
            id: "i1",
            kind: "post",
            label: "Celebrity verdict",
            due: "09:00",
            status: "posted",
            doneAt: "09:12",
            postUrl: "https://www.tiktok.com/",
            videoReady: true,
          },
          {
            id: "i2",
            kind: "post",
            label: "Before and after",
            due: "13:00",
            status: "postedNoLink",
            doneAt: "13:04",
            findBy: "Due Mon, Sep 21, 13:00 · Marked posted 13:04",
            videoReady: true,
          },
          {
            id: "i3",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:30",
            status: "logged",
            doneAt: "08:41",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 17,
          },
          {
            id: "i4",
            kind: "warmup",
            label: "Warmup, evening",
            due: "19:00",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
          },
        ],
      },
      {
        id: "a2",
        handle: "@character2.clips",
        platform: "instagram",
        character: "Character 2",
        items: [
          {
            // Handed out yesterday morning and still not posted: past the
            // bell's 24 hours, so the row says so too (P12). i11 below is
            // carried over from yesterday afternoon and is not overdue yet,
            // which is the quiet case the list keeps.
            id: "i5o",
            kind: "post",
            label: "ASMR routine",
            due: "10:00",
            status: "todo",
            carriedOverFrom: "yesterday",
            overdueFor: "26\u00a0h",
            videoReady: true,
          },
          {
            id: "i5",
            kind: "post",
            label: "Peptide myth",
            due: "11:00",
            status: "todo",
            videoReady: true,
          },
          {
            // Logged short of its target: still open, and says how far it got.
            id: "i6",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:30",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 8,
          },
          {
            id: "i7",
            kind: "warmup",
            label: "Warmup, evening",
            due: "19:00",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
          },
        ],
      },
    ],
  },
  {
    id: "d2",
    name: "iPhone 2",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a3",
        handle: "@character3.lab",
        platform: "tiktok",
        character: "Character 3",
        items: [
          {
            id: "i8",
            kind: "post",
            label: "Celebrity verdict",
            due: "10:00",
            status: "posted",
            doneAt: "10:06",
            videoReady: true,
          },
          {
            id: "i9",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:00",
            status: "logged",
            doneAt: "08:19",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 19,
          },
          {
            id: "i10",
            kind: "warmup",
            label: "Warmup, evening",
            due: "18:30",
            status: "logged",
            doneAt: "18:47",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 16,
          },
        ],
      },
    ],
  },
  {
    id: "d3",
    name: "iPhone 3",
    model: "iPhone 13",
    isActive: true,
    accounts: [
      {
        id: "a4",
        handle: "@character4.notes",
        platform: "facebook",
        character: "Character 4",
        items: [
          {
            id: "i11",
            kind: "post",
            label: "Before and after",
            due: "16:00",
            status: "todo",
            carriedOverFrom: "yesterday",
            videoReady: true,
          },
          {
            // Three days behind: the last day it will carry over, and long
            // past the bell's 24 hours (P12).
            id: "i11b",
            kind: "post",
            label: "Celebrity verdict",
            due: "16:00",
            status: "todo",
            carriedOverFrom: "3 days ago",
            overdueFor: "3\u00a0days",
            lastDay: true,
            videoReady: true,
          },
          {
            id: "i12",
            kind: "post",
            label: "Peptide myth",
            due: "12:00",
            status: "failed",
            doneAt: "12:26",
            reason: "Upload kept spinning",
            videoReady: true,
          },
          {
            // The video never rendered, so Download cannot work.
            id: "i12b",
            kind: "post",
            label: "ASMR routine",
            due: "17:00",
            status: "todo",
            videoReady: false,
          },
          {
            // The script did this one.
            id: "i12c",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:30",
            status: "logged",
            doneAt: "09:14",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 15,
            automated: true,
          },
          {
            // The script has not run this one yet. Nobody can tick it, so a
            // script that has died stays visible instead of going quiet.
            id: "i12d",
            kind: "warmup",
            label: "Warmup, evening",
            due: "19:00",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
            automated: true,
          },
        ],

      },
    ],
  },
];

/** Everything today has been done, links and all. */
/**
 * P8: the clean-up after a ban, in the four states the ticket asks for.
 *  - iPhone 1: PART DONE, and a ban on a phone that still holds two healthy
 *    accounts, so the proxy stays and is not on the checklist.
 *  - iPhone 2: DONE, still showing for the rest of the day like any finished item.
 *  - iPhone 3: NOT STARTED, and the banned account was the last one on the
 *    phone, so retiring the proxy IS a step.
 */
const BAN: TodoDevice[] = [
  {
    ...WORK[0]!,
    cleanups: [
      {
        accountId: "b1",
        handle: "@character2.shop",
        platform: "tiktok",
        steps: [
          { id: "b1-1", kind: "signOut", label: "Sign out on the phone", detail: "iPhone 1", done: true, doneAt: "10:02" },
          { id: "b1-2", kind: "number", label: "Retire the number", detail: "+1 (555) 201-7781", done: false },
        ],
      },
    ],
  },
  {
    ...WORK[1]!,
    cleanups: [
      {
        accountId: "b2",
        handle: "@character3.clips",
        platform: "instagram",
        steps: [
          { id: "b2-1", kind: "signOut", label: "Sign out on the phone", detail: "iPhone 2", done: true, doneAt: "08:55" },
          { id: "b2-2", kind: "number", label: "Retire the number", detail: "+1 (555) 202-8873", done: true, doneAt: "09:10" },
        ],
      },
    ],
  },
  {
    ...WORK[2]!,
    // The banned account was the only one on this phone, so nothing else
    // is due here today.
    accounts: [],
    cleanups: [
      {
        accountId: "b3",
        handle: "@character4.notes",
        platform: "facebook",
        steps: [
          { id: "b3-1", kind: "signOut", label: "Sign out on the phone", detail: "iPhone 3", done: false },
          { id: "b3-2", kind: "number", label: "Retire the number", detail: "+1 (555) 203-1156", done: false },
          { id: "b3-3", kind: "proxy", label: "Retire the proxy", detail: "45.87.212.58:8000", done: false },
        ],
      },
    ],
  },
];

const DONE: TodoDevice[] = [
  {
    id: "d1",
    name: "iPhone 1",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a1",
        handle: "@character2.daily",
        platform: "tiktok",
        character: "Character 2",
        items: [
          {
            id: "i1",
            kind: "post",
            label: "Celebrity verdict",
            due: "09:00",
            status: "posted",
            doneAt: "09:12",
            videoReady: true,
          },
          {
            id: "i3",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:30",
            status: "logged",
            doneAt: "08:41",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 17,
          },
          {
            id: "i4",
            kind: "warmup",
            label: "Warmup, evening",
            due: "19:00",
            status: "logged",
            doneAt: "19:22",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 15,
          },
        ],
      },
    ],
  },
  {
    id: "d2",
    name: "iPhone 2",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a3",
        handle: "@character3.lab",
        platform: "instagram",
        character: "Character 3",
        items: [
          {
            id: "i8",
            kind: "post",
            label: "Peptide myth",
            due: "10:00",
            status: "posted",
            doneAt: "10:06",
            videoReady: true,
          },
          {
            id: "i9",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:00",
            status: "logged",
            doneAt: "08:19",
            targetMinutes: WARMUP_TARGET,
            loggedMinutes: 19,
          },
        ],
      },
    ],
  },
];

/** A phone switched off that still holds accounts with work owing. */
const PHONE_OFF: TodoDevice[] = [
  {
    id: "d1",
    name: "iPhone 1",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a1",
        handle: "@character2.daily",
        platform: "tiktok",
        character: "Character 2",
        items: [
          {
            id: "i1",
            kind: "post",
            label: "Celebrity verdict",
            due: "09:00",
            status: "posted",
            doneAt: "09:12",
            videoReady: true,
          },
          {
            id: "i4",
            kind: "warmup",
            label: "Warmup, evening",
            due: "19:00",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
          },
        ],
      },
    ],
  },
  {
    id: "d4",
    name: "iPhone 4",
    model: "iPhone 13",
    isActive: false,
    accounts: [
      {
        id: "a5",
        handle: "@character5.asmr",
        platform: "tiktok",
        character: "Character 5",
        items: [
          {
            id: "i13",
            kind: "post",
            label: "ASMR routine",
            due: "14:00",
            status: "todo",
            videoReady: true,
          },
          {
            id: "i14",
            kind: "warmup",
            label: "Warmup, morning",
            due: "08:30",
            status: "todo",
            targetMinutes: WARMUP_TARGET,
          },
        ],
      },
    ],
  },
];

/**
 * The layout under load, which P2 asks to see: a very long handle, a very long
 * content type name, and one phone carrying three accounts with six items each.
 */
const STRESS: TodoDevice[] = [
  {
    id: "d1",
    name: "iPhone 1",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a1",
        handle: "@character2.the.longest.handle.anyone.has.ever.registered",
        platform: "tiktok",
        character: "Character 2",
        items: [
          {
            id: "s1",
            kind: "post",
            label: "Celebrity peptide gone wrong, the long form version",
            due: "09:00",
            status: "todo",
            videoReady: true,
          },
          { id: "s2", kind: "post", label: "Before and after", due: "11:00", status: "todo", videoReady: true },
          { id: "s3", kind: "post", label: "Peptide myth", due: "13:00", status: "todo", videoReady: true },
          { id: "s4", kind: "post", label: "ASMR routine", due: "15:00", status: "todo", videoReady: true },
          { id: "s5", kind: "warmup", label: "Warmup, morning", due: "08:30", status: "todo", targetMinutes: WARMUP_TARGET },
          { id: "s6", kind: "warmup", label: "Warmup, evening", due: "19:00", status: "todo", targetMinutes: WARMUP_TARGET },
        ],
      },
      {
        id: "a2",
        handle: "@character3.clips",
        platform: "instagram",
        character: "Character 3",
        items: [
          { id: "s7", kind: "post", label: "Celebrity verdict", due: "09:30", status: "todo", videoReady: true },
          { id: "s8", kind: "post", label: "Before and after", due: "11:30", status: "todo", videoReady: true },
          { id: "s9", kind: "post", label: "Peptide myth", due: "13:30", status: "todo", videoReady: true },
          { id: "s10", kind: "post", label: "ASMR routine", due: "15:30", status: "todo", videoReady: true },
          { id: "s11", kind: "warmup", label: "Warmup, morning", due: "08:45", status: "todo", targetMinutes: WARMUP_TARGET },
          { id: "s12", kind: "warmup", label: "Warmup, evening", due: "19:30", status: "todo", targetMinutes: WARMUP_TARGET },
        ],
      },
      {
        id: "a3",
        handle: "@character4.notes",
        platform: "facebook",
        character: "Character 4",
        items: [
          { id: "s13", kind: "post", label: "Celebrity verdict", due: "10:00", status: "todo", videoReady: true },
          { id: "s14", kind: "post", label: "Before and after", due: "12:00", status: "todo", videoReady: true },
          { id: "s15", kind: "post", label: "Peptide myth", due: "14:00", status: "todo", videoReady: true },
          { id: "s16", kind: "post", label: "ASMR routine", due: "16:00", status: "todo", videoReady: true },
          { id: "s17", kind: "warmup", label: "Warmup, morning", due: "09:00", status: "todo", targetMinutes: WARMUP_TARGET },
          { id: "s18", kind: "warmup", label: "Warmup, evening", due: "20:00", status: "todo", targetMinutes: WARMUP_TARGET },
        ],
      },
    ],
  },
];

/** Tomorrow: the same phones, nothing started, so the load can be seen. */
const TOMORROW: TodoDevice[] = WORK.map((device) => ({
  ...device,
  accounts: device.accounts.map((account) => ({
    ...account,
    items: account.items
      .filter((item) => !item.carriedOverFrom)
      .map((item) => ({
        id: `${item.id}-t`,
        kind: item.kind,
        label: item.label,
        due: item.due,
        status: "todo" as const,
        targetMinutes: item.targetMinutes,
        videoReady: item.videoReady,
      })),
  })),
}));

export function todoPlaceholder(state: TodoState, day: TodoDay = 0): TodoDevice[] {
  if (state === "empty" || state === "noPhones") return [];
  // A day still to come has nothing done on it yet; a day gone by is closed.
  if (day > 0) return TOMORROW;
  if (day < 0) return DONE;
  if (state === "done") return DONE;
  if (state === "phoneOff") return PHONE_OFF;
  if (state === "stress") return STRESS;
  if (state === "ban") return BAN;
  return WORK;
}

/**
 * Something real for the drawn posts to hand to a phone, so the one-tap share
 * (2026-10-01) can be tried from `?todo=` without a real task on the list
 * (Garreth, 2026-10-02: test it on Czedrick's phone with dummy content).
 *
 * Real stored files, so the download and the share menu are the real ones:
 * a 5 MB video and a 5-slide carousel, taking turns down the list, each with
 * the song its lane picks most (a null song draws no song line). The caption
 * says it is a test in case it ever gets pasted. Nothing here saves, because
 * every write on the To-do list waits for the live board; the delivery id is
 * never sent.
 */
const SAMPLE_STORAGE = "https://qlcmgxgwpzmiebzxflai.supabase.co/storage/v1/object/public";
const SAMPLE_VIDEO = [`${SAMPLE_STORAGE}/rich-life-images/owg_renders/2BA-267-V1.mp4`];
const SAMPLE_CAROUSEL = [1, 2, 3, 4, 5].map(
  (n) => `${SAMPLE_STORAGE}/carousel-renders/SI-2VHRUH-1/slide_0${n}.jpg`,
);
const SAMPLE_CAPTION = "TEST POST, do not publish. Checking the one-tap share from the To-do list.";
const SAMPLE_COMMENT =
  "TEST COMMENT, do not publish. This is where the rest of the story goes, under the video, once it is up.";

export function todoPlaceholderExtras(devices: TodoDevice[]): TodoExtras {
  const extras: TodoExtras = {};
  let n = 0;
  for (const device of devices) {
    for (const account of device.accounts) {
      for (const item of account.items) {
        if (item.kind !== "post") continue;
        const video = n++ % 2 === 0;
        extras[item.id] = {
          deliveryId: -1,
          caption: SAMPLE_CAPTION,
          media: video ? SAMPLE_VIDEO : SAMPLE_CAROUSEL,
          song: video ? "Muni Long - Made For Me" : "Miley Cyrus - Flowers",
          // Every other video carries a comment, so the line can be seen here.
          comment: video && n % 4 === 1 ? SAMPLE_COMMENT : null,
        };
      }
    }
  }
  return extras;
}

/** Whether the emptiness is "no phones at all" or "phones, nothing due". */
export function todoEmptyReason(state: TodoState): "noPhones" | "nothingDue" | null {
  if (state === "noPhones") return "noPhones";
  if (state === "empty") return "nothingDue";
  return null;
}

/**
 * An item nobody has to touch again. A post still owing its link is NOT done.
 *
 * `failed` is terminal (Garreth, 2026-09-22: "failed posts should be dumped").
 * A failed post is not handed out again and does not carry over to tomorrow,
 * so it must settle here — otherwise decision 5 brings it back for three days
 * running. It also means PF-05's one-row-per-post rule never gets in the way:
 * nothing ever needs a second row for the same post.
 */
export function isItemFinished(item: TodoItem): boolean {
  return (
    item.status === "posted" ||
    item.status === "logged" ||
    item.status === "skipped" ||
    item.status === "failed"
  );
}

export function isItemOpen(item: TodoItem): boolean {
  return !isItemFinished(item);
}

/**
 * Carried-over items sit ABOVE today's, inside their account (P2's open
 * question, decided here): they are the oldest work and the only work with a
 * deadline of its own, since an item stops carrying over after three days.
 * Among those, the overdue ones go first (P12). Otherwise, time order.
 */
export function sortItems(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => {
    if (Boolean(a.carriedOverFrom) !== Boolean(b.carriedOverFrom)) {
      return a.carriedOverFrom ? -1 : 1;
    }
    if (Boolean(a.overdueFor) !== Boolean(b.overdueFor)) {
      return a.overdueFor ? -1 : 1;
    }
    return a.due.localeCompare(b.due);
  });
}

export type DeviceProgress = {
  done: number;
  total: number;
  /** Posts marked done that still owe a link — counted done, but called out. */
  linksToAdd: number;
  finished: boolean;
};

/**
 * The count on a device block. It has to say which kind of done it is counting
 * (P1): "7 of 7 · 2 links to add" is a finished phone that still owes links.
 */
export function deviceProgress(device: TodoDevice): DeviceProgress {
  const items = device.accounts.flatMap((a) => a.items);
  // A ban's steps are work on this phone like any other, so a phone with a
  // clean-up still open is not finished (P8).
  const steps = (device.cleanups ?? []).flatMap(cleanupSteps);
  const done = items.filter(isItemFinished).length + steps.filter((st) => st.done).length;
  const total = items.length + steps.length;
  const linksToAdd = items.filter((i) => i.status === "postedNoLink").length;
  return { done, total, linksToAdd, finished: done === total };
}

export type AccountProgress = {
  posts: { done: number; total: number };
  warmups: { done: number; total: number };
};

/**
 * How an account stands for the day, at a glance (Garreth, 2026-09-22):
 * whether its posting is done and whether its warmups are, without reading
 * every row.
 */
export function accountProgress(account: TodoAccount): AccountProgress {
  const count = (kind: TodoItemKind) => {
    const items = account.items.filter((i) => i.kind === kind);
    return { done: items.filter(isItemFinished).length, total: items.length };
  };
  return { posts: count("post"), warmups: count("warmup") };
}

/** Every post across the fleet that was marked done without its link. */
export function linksOwed(devices: TodoDevice[]): number {
  return devices.reduce((n, d) => n + deviceProgress(d).linksToAdd, 0);
}

/* ------------------------------------------------------------------------ *
 * P5 — the device page.
 *
 * The same invented farm as above, seen from one phone. The device page is a
 * working screen on live rows (PF-02 built it), so this NEVER replaces them
 * quietly: `?demo=full|new|off` on the URL draws the invented phone, and
 * without it the page reads the database as it always has. That is the rule
 * the Accounts page's by-phone view already follows.
 *
 * PF-04, PF-05 and PF-07 have landed and a real phone's page now reads its
 * day from `todo.ts`; this stays only as the `?demo=` drawing. Its accounts
 * carry REAL profile names (Profile 21 and up), so nothing drawn from it may
 * ever save.
 * ------------------------------------------------------------------------ */

/** The three shapes a phone's page has to be judged in (P5's states). */
export type DevicePageState = "full" | "new" | "off";

const DEVICE_PAGE_STATES: DevicePageState[] = ["full", "new", "off"];

/** `?demo=` — null when the page should read real rows. `?demo=1` means "full". */
export function parseDevicePageState(
  raw: string | string[] | undefined,
): DevicePageState | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === undefined) return null;
  if (v === "1" || v === "") return "full";
  return (DEVICE_PAGE_STATES as string[]).includes(v) ? (v as DevicePageState) : null;
}

/**
 * What the Accounts block adds to what the to-do list already knows about an
 * account: its health, who warms it up (P4), and when it last did each thing.
 * Keyed by the account id used in `today` below.
 */
export type DevicePageAccount = {
  id: string;
  /** A value from the health ladder, so the page can use the app's own tone. */
  health: string;
  /** P4's warmup mode. The device page SHOWS it; Accounts is where it changes. */
  automated: boolean;
  lastPost: string | null;
  lastWarmup: string | null;
};

/** One row of the warmup history: manual and scripted told apart by `automated`. */
export type WarmupSession = {
  id: string;
  handle: string;
  label: string;
  /** "Today 08:41", already in the phone's own timezone. */
  when: string;
  minutes: number;
  automated: boolean;
};

export type DevicePagePlaceholder = {
  name: string;
  model: string;
  iosVersion: string;
  proxy: string;
  timezone: string;
  notes: string;
  isActive: boolean;
  /** Today's work for this phone only, in the shape the to-do screens draw. */
  today: TodoDevice;
  accounts: DevicePageAccount[];
  warmups: WarmupSession[];
};

/** A phone carrying its three accounts, mid-morning. */
const P5_FULL: DevicePagePlaceholder = {
  name: "iPhone 1",
  model: "iPhone 12",
  iosVersion: "17.5.1",
  proxy: "45.87.212.10:8000",
  timezone: "America/New_York",
  notes: "Bottom shelf, left.",
  isActive: true,
  today: {
    id: "d1",
    name: "iPhone 1",
    model: "iPhone 12",
    isActive: true,
    accounts: [
      {
        id: "a1",
        handle: "@character2.daily",
        platform: "tiktok",
        character: "Character 2",
        items: [
          { id: "p1", kind: "post", label: "Celebrity verdict", due: "09:00", status: "posted", doneAt: "09:12", videoReady: true },
          { id: "p2", kind: "post", label: "Before and after", due: "13:00", status: "postedNoLink", doneAt: "13:04", findBy: "Due Mon, Sep 21, 13:00 · Marked posted 13:04", videoReady: true },
          { id: "p3", kind: "warmup", label: "Warmup, morning", due: "08:30", status: "logged", doneAt: "08:41", targetMinutes: WARMUP_TARGET, loggedMinutes: 17 },
          { id: "p4", kind: "warmup", label: "Warmup, evening", due: "19:00", status: "todo", targetMinutes: WARMUP_TARGET },
        ],
      },
      {
        id: "a2",
        handle: "@character2.clips",
        platform: "instagram",
        character: "Character 2",
        items: [
          { id: "p5", kind: "post", label: "Peptide myth", due: "11:00", status: "todo", videoReady: true },
          { id: "p6", kind: "warmup", label: "Warmup, morning", due: "08:30", status: "logged", doneAt: "08:59", targetMinutes: WARMUP_TARGET, loggedMinutes: 16 },
          // Logged so one account shows a FINISHED half of its day: the device
          // page draws that as the cyan "Warmup done" pill, and a review that
          // never renders a state cannot judge it (P5, round three).
          { id: "p7", kind: "warmup", label: "Warmup, evening", due: "19:00", status: "logged", doneAt: "19:06", targetMinutes: WARMUP_TARGET, loggedMinutes: 16 },
        ],
      },
      {
        // a4, not a3: the same invented account is a4 on the To-do page, and
        // the device page's pills link to it by id. Two different accounts
        // sharing one id would land the link on the wrong one (P5, round
        // three). Real account ids make this moot.
        id: "a4",
        handle: "@character4.notes",
        platform: "facebook",
        character: "Character 4",
        items: [
          { id: "p8", kind: "post", label: "Before and after", due: "16:00", status: "todo", carriedOverFrom: "yesterday", videoReady: true },
          { id: "p9", kind: "warmup", label: "Warmup, morning", due: "08:30", status: "logged", doneAt: "09:14", targetMinutes: WARMUP_TARGET, loggedMinutes: 15, automated: true },
          { id: "p10", kind: "warmup", label: "Warmup, evening", due: "19:00", status: "todo", targetMinutes: WARMUP_TARGET, automated: true },
        ],
      },
    ],
  },
  accounts: [
    { id: "a1", health: "healthy", automated: false, lastPost: "Today 09:12", lastWarmup: "Today 08:41" },
    { id: "a2", health: "warming", automated: false, lastPost: "Yesterday 14:02", lastWarmup: "Today 08:59" },
    { id: "a4", health: "watch", automated: true, lastPost: "2 days ago", lastWarmup: "Today 09:14" },
  ],
  warmups: [
    { id: "w1", handle: "@character4.notes", label: "Warmup, morning", when: "Today 09:14", minutes: 15, automated: true },
    { id: "w2", handle: "@character2.clips", label: "Warmup, morning", when: "Today 08:59", minutes: 16, automated: false },
    { id: "w3", handle: "@character2.daily", label: "Warmup, morning", when: "Today 08:41", minutes: 17, automated: false },
    { id: "w4", handle: "@character2.daily", label: "Warmup, evening", when: "Yesterday 19:22", minutes: 15, automated: false },
    { id: "w5", handle: "@character4.notes", label: "Warmup, evening", when: "Yesterday 19:08", minutes: 15, automated: true },
    { id: "w6", handle: "@character2.clips", label: "Warmup, morning", when: "Yesterday 08:36", minutes: 18, automated: false },
  ],
};

/** Registered this morning: no accounts on it yet, so no work and no history. */
const P5_NEW: DevicePagePlaceholder = {
  name: "iPhone 5",
  model: "iPhone 13",
  iosVersion: "",
  proxy: "",
  timezone: "",
  notes: "",
  isActive: true,
  today: { id: "d5", name: "iPhone 5", model: "iPhone 13", isActive: true, accounts: [] },
  accounts: [],
  warmups: [],
};

/** Switched off, and still owing its work — the phone does not stop the day. */
const P5_OFF: DevicePagePlaceholder = {
  name: "iPhone 4",
  model: "iPhone 13",
  iosVersion: "17.4",
  proxy: "45.87.212.14:8000",
  timezone: "America/New_York",
  notes: "Screen cracked, waiting on a replacement.",
  isActive: false,
  today: {
    id: "d4",
    name: "iPhone 4",
    model: "iPhone 13",
    isActive: false,
    accounts: [
      {
        id: "a5",
        handle: "@character5.asmr",
        platform: "tiktok",
        character: "Character 5",
        items: [
          { id: "o1", kind: "post", label: "ASMR routine", due: "14:00", status: "todo", videoReady: true },
          { id: "o2", kind: "warmup", label: "Warmup, morning", due: "08:30", status: "todo", targetMinutes: WARMUP_TARGET },
          { id: "o3", kind: "warmup", label: "Warmup, evening", due: "19:00", status: "todo", targetMinutes: WARMUP_TARGET },
        ],
      },
    ],
  },
  accounts: [
    { id: "a5", health: "no data", automated: false, lastPost: "3 days ago", lastWarmup: "3 days ago" },
  ],
  warmups: [
    { id: "w7", handle: "@character5.asmr", label: "Warmup, morning", when: "3 days ago 08:44", minutes: 16, automated: false },
    { id: "w8", handle: "@character5.asmr", label: "Warmup, evening", when: "4 days ago 19:11", minutes: 15, automated: false },
  ],
};

export function devicePlaceholder(state: DevicePageState): DevicePagePlaceholder {
  if (state === "new") return P5_NEW;
  if (state === "off") return P5_OFF;
  return P5_FULL;
}

/**
 * The id of an account's group on the To-do page, so another screen can link
 * straight to it. One helper rather than two spellings, because a link that
 * silently lands at the top of the page looks like it worked.
 */
export function todoAnchor(accountId: string): string {
  return `todo-${accountId}`;
}
