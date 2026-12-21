import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { markCommentReply } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

const STATUS = { done: "done", skip: "skipped", undo: "todo" } as const;

/**
 * POST /api/comment-strategy/reply — `{ setId, action }`, action done, skip
 * or undo. Her reply to the planted comment, ticked on the To-do (CS-08).
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown; action?: unknown } | null;
  const action = typeof body?.action === "string" && body.action in STATUS ? (body.action as keyof typeof STATUS) : null;
  if (!isUuid(body?.setId) || !action) return NextResponse.json({ error: "This reply is no longer on the list." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    if (!(await markCommentReply(body.setId, STATUS[action], by))) {
      return NextResponse.json({ error: "This reply is no longer on the list." }, { status: 404 });
    }
    await auditLog({ userEmail: by, action: `comment_strategy_reply_${action}`, target: `set ${body.setId}`, newValue: { status: STATUS[action] } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The reply could not be saved" }, { status: 502 });
  }
}
