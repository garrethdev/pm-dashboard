import { ACCOUNT_FK_COL } from "@/lib/data/account-id";
import { sbRest } from "@/lib/data/supabase";
import { sbFetch } from "@/lib/data/warmup-sessions";
import { recordFollow, removeFollow } from "@/lib/data/follow-creators";
import type { Action, RunReason, SkipReason, TaskStatus } from "@/lib/data/hand-warmup-rules";

/**
 * Hand warm-up rows: reading them for the To-do, and ticking them. The rules:
 * hand-warmup-rules.ts. The daily planner: src/server/hand-warmups.ts.
 *
 * Their own tables, never warmup_sessions (the two daily scroll sessions)
 * nor post_deliveries (the health views count every row there as a post).
 * Service role only.
 */

export const RUN_TABLE = "hand_warmup_runs";
export const TASK_TABLE = "hand_warmup_tasks";

export interface HandTaskRow {
  id: number;
  run_id: number;
  account_id: string;
  day_no: number;
  position: number;
  due_date: string;
  action: Action;
  creator_id: number | null;
  creator_handle: string | null;
  status: TaskStatus;
  done_at: string | null;
  done_by: string | null;
  run: { reason: RunReason; days_planned: number; evidence: { days_since_warmup?: number | null } | null } | null;
}

const TASK_COLS =
  `id,run_id,${ACCOUNT_FK_COL},day_no,position,due_date,action,creator_id,creator_handle,status,done_at,done_by,` +
  "run:hand_warmup_runs(reason,days_planned,evidence)";

/**
 * The tasks that could belong on a day's To-do for these accounts: every one
 * still open, wherever it was due (carry-over is applied by the board), and
 * every one ticked since `from`.
 */
export async function readHandTasksForBoard(accountIds: string[], from: Date): Promise<HandTaskRow[]> {
  if (accountIds.length === 0) return [];
  const inList = `(${accountIds.join(",")})`;
  const [open, done] = await Promise.all([
    sbRest<HandTaskRow[]>(`${TASK_TABLE}?select=${TASK_COLS}&account_id=in.${inList}&status=eq.todo`),
    sbRest<HandTaskRow[]>(
      `${TASK_TABLE}?select=${TASK_COLS}&account_id=in.${inList}&status=in.(done,skipped)` +
        `&done_at=gte.${from.toISOString()}`,
    ),
  ]);
  return [...open, ...done];
}

export async function getHandTask(id: number): Promise<HandTaskRow | null> {
  const rows = await sbRest<HandTaskRow[]>(`${TASK_TABLE}?select=${TASK_COLS}&id=eq.${id}&limit=1`);
  return rows[0] ?? null;
}

export class HandTaskWriteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type HandTaskAction = "done" | "skip" | "undo";

/**
 * What a tick does to a task:
 *  - `done`: it was done. A follow is also recorded in creator_follows, so the
 *    Creators to follow page and the planner both know about it.
 *  - `skip`: it could not be done (the creator has no story today, the post
 *    is gone). The run still moves on. Since 2026-12-15 it carries why
 *    (SKIP_REASONS) and an optional note; the planner reads the reason.
 *  - `undo`: a wrong tap, put back on the list. A recorded follow is taken back.
 *
 * Each write names the status it expects to find, so two people ticking the
 * same task cannot overwrite each other.
 */
export async function markHandTask(
  task: HandTaskRow,
  action: HandTaskAction,
  userEmail: string,
  skip?: { reason: SkipReason | null; note: string | null },
): Promise<HandTaskRow> {
  const now = new Date().toISOString();
  const from = action === "undo" ? "in.(done,skipped)" : "eq.todo";
  const patch =
    action === "undo"
      ? { status: "todo", done_at: null, done_by: null, skip_reason: null, skip_note: null }
      : action === "done"
        ? { status: "done", done_at: now, done_by: userEmail }
        : {
            status: "skipped",
            done_at: now,
            done_by: userEmail,
            skip_reason: skip?.reason ?? null,
            skip_note: skip?.note ?? null,
          };
  const res = await sbFetch(`${TASK_TABLE}?id=eq.${task.id}&status=${from}&select=${TASK_COLS}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ ...patch, updated_at: now }),
  });
  if (!res.ok) throw new HandTaskWriteError(`Couldn't save that (HTTP ${res.status}). Nothing was changed.`, 502);
  const rows = (await res.json()) as HandTaskRow[];
  if (rows.length === 0) throw new HandTaskWriteError("Somebody else has already changed this task.", 409);

  // The follow record follows the tick. A failure here is reported but does
  // not undo the tick: the task was done either way.
  if (task.action === "follow" && task.creator_id !== null) {
    try {
      if (action === "done") await recordFollow(task.creator_id, task.account_id);
      else if (action === "undo" && task.status === "done") await removeFollow(task.creator_id, task.account_id);
    } catch (err) {
      console.error("[hand-warmups] follow record failed", task.id, err);
    }
  }
  return rows[0]!;
}
