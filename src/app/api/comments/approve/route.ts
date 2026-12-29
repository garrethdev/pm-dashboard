import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { approveGeneratedSet } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comments/approve — `{ setId, approve }`. A Comment Generator set
 * is approved before it can be bought (2026-12-29); /api/comments/order
 * refuses one that is not. `approve: false` takes it back.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown; approve?: unknown } | null;
  if (!isUuid(body?.setId) || typeof body?.approve !== "boolean") return NextResponse.json({ error: "No such comment set." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    if (!(await approveGeneratedSet(body.setId, body.approve, by))) {
      return NextResponse.json({ error: "These comments changed. Reload the page." }, { status: 409 });
    }
    await auditLog({ userEmail: by, action: body.approve ? "comments_approve" : "comments_approve_undo", target: `set ${body.setId}` });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Not saved" }, { status: 502 });
  }
}
