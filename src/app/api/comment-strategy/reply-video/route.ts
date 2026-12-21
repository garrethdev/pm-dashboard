import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { markCommentReplyVideo } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

const STATUS = { done: "posted", skip: "skipped", undo: "made" } as const;

/**
 * POST /api/comment-strategy/reply-video — `{ id, action }`, action done, skip
 * or undo. The video answering a planted comment, ticked on the To-do (CS-10).
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { id?: unknown; action?: unknown } | null;
  const action = typeof body?.action === "string" && body.action in STATUS ? (body.action as keyof typeof STATUS) : null;
  const id = typeof body?.id === "number" && Number.isSafeInteger(body.id) && body.id > 0 ? body.id : null;
  if (id === null || !action) return NextResponse.json({ error: "This reply is no longer on the list." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    if (!(await markCommentReplyVideo(id, STATUS[action], by))) {
      return NextResponse.json({ error: "This reply is no longer on the list." }, { status: 404 });
    }
    await auditLog({ userEmail: by, action: `comment_strategy_reply_video_${action}`, target: `reply ${id}`, newValue: { status: STATUS[action] } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The reply could not be saved" }, { status: 502 });
  }
}
