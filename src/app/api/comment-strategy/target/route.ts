import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { MAX_TARGET_POSTS, MAX_WEEKLY_BUDGET, parseCommentTarget } from "@/lib/data/comment-week";
import { setCommentTarget } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comment-strategy/target — `{ posts, budget }`. How many posts a
 * week should get bought comments, and the most to spend on them (2026-12-29).
 * Both are the limits the picks and the buying already keep to, so they change
 * from the next check on.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { posts?: unknown; budget?: unknown } | null;
  const target = parseCommentTarget(body?.posts, body?.budget);
  if (!target) {
    return NextResponse.json({ error: `Pick 1 to ${MAX_TARGET_POSTS} posts and $1 to $${MAX_WEEKLY_BUDGET}.` }, { status: 400 });
  }
  try {
    const by = await actingUserEmail();
    await setCommentTarget(target, by);
    await auditLog({ userEmail: by, action: "comment_strategy_target", target: "comment strategy", newValue: { ...target } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Not saved" }, { status: 502 });
  }
}
