import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { cancelCommentSet } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comments/cancel — `{ setId }`. Stops a set that is still being
 * written: one with comments from before keeps them, a new one is removed.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown } | null;
  if (!isUuid(body?.setId)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  try {
    const by = await actingUserEmail();
    const result = await cancelCommentSet(body.setId);
    if (!result) return NextResponse.json({ error: "These comments are no longer being written." }, { status: 409 });
    await auditLog({ userEmail: by, action: "comments_cancel", target: `set ${body.setId}`, newValue: { result } });
    return NextResponse.json({ result });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The comments could not be cancelled" }, { status: 502 });
  }
}
