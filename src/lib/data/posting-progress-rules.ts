import {
  addDays,
  etDay,
  weekdayOf,
} from "@/lib/data/work-week-rules";

/**
 * How posting is going against the target, for the Physical dashboard's
 * Posting card (asked for 2026-12-23). Plain functions, so the browser and
 * the tests can use them; reading and saving are in `posting-progress.ts`.
 *
 * WHAT COUNTS, all in New York days, weeks running Sunday to Saturday:
 *  - POSTED belongs to the day it went out, so Friday's post done on Sunday
 *    is Sunday's. A Facebook copy of an Instagram post is a post of its own.
 *  - NO LINK is a posted one whose link nobody has yet, the robots included.
 *    The To-do list waits two days before asking for one; this counts it at
 *    once, or today's number could never be anything but zero.
 *  - MISSED belongs to the day it was DUE: marked failed, or its day is over
 *    and it is still open. One that goes out late stops being missed.
 *  - TO GO is due in the period and still open, or scheduled inside the
 *    platform and not live yet.
 * A skipped post was pulled on purpose and counts as nothing.
 *
 * ONLY THE WEEK HAS A TARGET. A day is measured against what is planned for
 * it, never a fixed share of the week: what matters is reaching the week.
 */

/** What the target is until someone changes it (2026-12-23). */
export const DEFAULT_WEEKLY_TARGET = 290;
export const MAX_WEEKLY_TARGET = 5000;

/** A usable weekly target, or null. */
export function parseWeeklyTarget(raw: unknown): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= MAX_WEEKLY_TARGET
    ? raw
    : null;
}

/** The Sunday that starts the week a New York date is in. */
export function weekStartOf(day: string): string {
  return addDays(day, -weekdayOf(day));
}

export interface ProgressRow {
  content_type: string;
  status: string;
  post_url: string | null;
  done_at: string | null;
  due_at: string;
}

export interface ProgressCounts {
  posted: number;
  noLink: number;
  missed: number;
  toGo: number;
}

export interface PeriodProgress extends ProgressCounts {
  /** The week's target; for a day, the posts planned for it (out + to go). */
  goal: number;
  byType: (ProgressCounts & { contentType: string; label: string })[];
}

export interface PostingProgress {
  weeklyTarget: number;
  /** Posts this week is heading for by Saturday, days not planned yet
   *  included (posting_week_outlook in the database, which the Smart
   *  Scheduler reads too). Null when it could not be worked out. */
  expected: number | null;
  today: PeriodProgress;
  week: PeriodProgress;
}

function tally(
  rows: readonly ProgressRow[],
  from: string,
  to: string,
  today: string,
  target: number | null,
  labels: ReadonlyMap<string, string>,
): PeriodProgress {
  const total: ProgressCounts = { posted: 0, noLink: 0, missed: 0, toGo: 0 };
  const types = new Map<string, ProgressCounts>();
  const within = (day: string) => day >= from && day <= to;

  for (const row of rows) {
    const add: (keyof ProgressCounts)[] = [];
    const dueDay = etDay(new Date(row.due_at));
    if (row.status === "posted") {
      if (row.done_at && within(etDay(new Date(row.done_at)))) {
        add.push("posted");
        if (!row.post_url?.trim()) add.push("noLink");
      }
    } else if (within(dueDay)) {
      if (row.status === "failed" || (row.status === "queued" && dueDay < today)) add.push("missed");
      else if (row.status === "queued" || row.status === "scheduled") add.push("toGo");
    }
    if (add.length === 0) continue;
    const mine = types.get(row.content_type) ?? { posted: 0, noLink: 0, missed: 0, toGo: 0 };
    for (const key of add) {
      total[key] += 1;
      mine[key] += 1;
    }
    types.set(row.content_type, mine);
  }

  return {
    ...total,
    goal: target ?? total.posted + total.toGo,
    byType: [...types]
      .map(([contentType, counts]) => ({
        contentType,
        label: labels.get(contentType) ?? contentType,
        ...counts,
      }))
      .sort((a, b) => b.posted - a.posted || b.missed - a.missed || a.label.localeCompare(b.label)),
  };
}

export function buildPostingProgress(
  rows: readonly ProgressRow[],
  opts: {
    now: Date;
    weeklyTarget: number;
    expected: number | null;
    labels: ReadonlyMap<string, string>;
  },
): PostingProgress {
  const today = etDay(opts.now);
  const start = weekStartOf(today);
  return {
    weeklyTarget: opts.weeklyTarget,
    expected: opts.expected,
    today: tally(rows, today, today, today, null, opts.labels),
    week: tally(rows, start, addDays(start, 6), today, opts.weeklyTarget, opts.labels),
  };
}

/** Whether the week is on course to miss its target. */
export function weekAtRisk(p: PostingProgress): boolean {
  return p.expected !== null && p.expected < p.weeklyTarget;
}
