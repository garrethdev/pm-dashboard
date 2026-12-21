import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { decideCommentSet } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

const ACTIONS = ["approve", "skip", "undo"] as const;
type Action = (typeof ACTIONS)[number];

/**
 * POST /api/comment-strategy/approve — `{ setId, action }`, action approve,
 * skip or undo. Yurie's yes or no on a picked post's comments, from the To-do
 * (Garreth, 2026-12-21): nothing is bought before she approves.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown; action?: unknown } | null;
  const action = ACTIONS.find((a) => a === body?.action) as Action | undefined;
  if (!isUuid(body?.setId) || !action) return NextResponse.json({ error: "These comments are no longer on the list." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    if (!(await decideCommentSet(body.setId, action, by))) {
      const why = action === "undo" ? "These comments were already bought." : "These comments are no longer waiting.";
      return NextResponse.json({ error: why }, { status: 409 });
    }
    await auditLog({ userEmail: by, action: `comment_strategy_set_${action}`, target: `set ${body.setId}`, newValue: { action } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Not saved" }, { status: 502 });
  }
}
