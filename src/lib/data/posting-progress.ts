import {
  DEFAULT_WEEKLY_TARGET,
  buildPostingProgress,
  parseWeeklyTarget,
  weekStartOf,
  type PostingProgress,
  type ProgressRow,
} from "@/lib/data/posting-progress-rules";
import { sbRest, sbRestAll } from "@/lib/data/supabase";
import { contentLabels } from "@/lib/data/todo";
import { sbFetch } from "@/lib/data/warmup-sessions";
import { addDays, etDay, startOfEtDay } from "@/lib/data/work-week";

/**
 * Reading the posting progress and its target. The rules for what counts are
 * in `posting-progress-rules.ts`.
 *
 * Not cached, the same rule as the To-do list below it on the page: a post
 * ticked there has to show here at once.
 */

/** The weekly target, kept on the one-row `work_week` setting. Falls back to
 *  the default when it cannot be read, as the days off do. */
export async function getWeeklyTarget(): Promise<number> {
  try {
    const rows = await sbRest<{ weekly_post_target: unknown }[]>(
      "work_week?select=weekly_post_target&limit=1",
    );
    return parseWeeklyTarget(rows[0]?.weekly_post_target) ?? DEFAULT_WEEKLY_TARGET;
  } catch {
    return DEFAULT_WEEKLY_TARGET;
  }
}

/** Saves a target the caller has already checked with parseWeeklyTarget. */
export async function setWeeklyTarget(target: number): Promise<void> {
  const res = await sbFetch("work_week?id=eq.true", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ weekly_post_target: target, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`Couldn't save the target (HTTP ${res.status})`);
  const rows = (await res.json()) as unknown[];
  if (rows.length !== 1) throw new Error("The target setting is missing from the database");
}

/** Where the week is heading. Null when it cannot be read: the card then
 *  shows the count without a warning. */
async function getWeekExpected(weekStart: string): Promise<number | null> {
  try {
    const rows = await sbRest<{ expected: number }[]>(
      `rpc/posting_week_outlook?p_week_start=${weekStart}`,
    );
    return rows[0]?.expected ?? null;
  } catch {
    return null;
  }
}

export async function getPostingProgress(now: Date = new Date()): Promise<PostingProgress> {
  const start = weekStartOf(etDay(now));
  const from = startOfEtDay(start).toISOString();
  const to = startOfEtDay(addDays(start, 7)).toISOString();
  const [rows, weeklyTarget, expected, labels] = await Promise.all([
    // What went out this week, whenever it was due, and what was due this
    // week and has not gone out.
    sbRestAll<ProgressRow>(
      "post_deliveries?select=content_type,status,post_url,done_at,due_at" +
        `&or=(and(status.eq.posted,done_at.gte.${from},done_at.lt.${to}),` +
        `and(status.in.(queued,scheduled,failed),due_at.gte.${from},due_at.lt.${to}))&order=id.asc`,
    ),
    getWeeklyTarget(),
    getWeekExpected(start),
    contentLabels(),
  ]);
  return buildPostingProgress(rows, { now, weeklyTarget, expected, labels });
}
