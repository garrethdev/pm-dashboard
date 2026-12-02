import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { discardCommentSet } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/** POST /api/comments/discard — `{ setId }`. Removes a written set that was not bought. */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown } | null;
  if (!isUuid(body?.setId)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  try {
    const by = await actingUserEmail();
    const ok = await discardCommentSet(body.setId);
    if (!ok) return NextResponse.json({ error: "These comments are bought or still being written." }, { status: 409 });
    await auditLog({ userEmail: by, action: "comments_discard", target: `set ${body.setId}` });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The comments could not be discarded" }, { status: 502 });
  }
}
