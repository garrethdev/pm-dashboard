import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { TODO_TAG } from "@/lib/data/cache";
import { actingUserEmail, auditLog } from "@/lib/data/writes";
import { HandTaskWriteError, getHandTask, markHandTask, type HandTaskAction } from "@/lib/data/hand-warmups";
import { SKIP_NOTE_MAX, isSkipReason } from "@/lib/data/hand-warmup-rules";

/**
 * POST /api/hand-warmups/tasks/:id — a hand warm-up task ticked on the To-do.
 * `done`, `skip` (it could not be done) or `undo` (a wrong tap). A skip may
 * carry `reason` (SKIP_REASONS) and `note` (2026-12-15); both optional, so an
 * older open page that sends neither still works.
 *
 * A retry that asks for what the row already says is answered ok, so Try
 * again cannot save twice; anything else that finds the row moved on is
 * refused with 409 rather than overwriting somebody else's answer.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;

  const { id: raw } = await params;
  if (!/^[1-9]\d{0,12}$/.test(raw)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const id = Number(raw);

  let body: { action?: unknown; reason?: unknown; note?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const action = body.action as HandTaskAction;
  if (!["done", "skip", "undo"].includes(action)) {
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }
  if (body.reason != null && !isSkipReason(body.reason)) {
    return NextResponse.json({ error: "unknown reason" }, { status: 400 });
  }
  if (body.note != null && (typeof body.note !== "string" || body.note.length > SKIP_NOTE_MAX)) {
    return NextResponse.json({ error: `Keep the note under ${SKIP_NOTE_MAX} characters.` }, { status: 400 });
  }
  const skip =
    action === "skip"
      ? {
          reason: isSkipReason(body.reason) ? body.reason : null,
          note: typeof body.note === "string" && body.note.trim() !== "" ? body.note.trim() : null,
        }
      : undefined;

  try {
    const row = await getHandTask(id);
    if (!row) return NextResponse.json({ error: "That task is no longer on the list." }, { status: 404 });
    if (row.status === "expired") {
      return NextResponse.json({ error: "That task has expired: the list has moved on to the next day." }, { status: 409 });
    }

    const alreadyThere =
      (action === "done" && row.status === "done") ||
      (action === "skip" && row.status === "skipped") ||
      (action === "undo" && row.status === "todo");
    if (alreadyThere) return NextResponse.json({ ok: true, task: row, alreadyThere: true });

    const userEmail = await actingUserEmail();
    const task = await markHandTask(row, action, userEmail, skip);
    await auditLog({
      userEmail,
      action: `hand_warmup_${action}`,
      target: String(id),
      oldValue: { status: row.status, account_id: row.account_id, action: row.action, creator_id: row.creator_id },
      newValue: { status: task.status, ...(skip ? { skip_reason: skip.reason, skip_note: skip.note } : {}) },
    });
    revalidateTag(TODO_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, task });
  } catch (err) {
    if (err instanceof HandTaskWriteError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: err instanceof Error ? err.message : "saving failed" }, { status: 502 });
  }
}
