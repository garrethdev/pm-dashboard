import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { COMMENTS_PER_POST_MAX, COMMENTS_PER_POST_MIN } from "@/lib/data/comment-strategy";
import { setCommentsPerPost } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comment-strategy/settings — `{ commentsPerPost }`. How many
 * comments each picked post gets, the planted story included (Garreth,
 * 2026-12-21). Sets already written keep their number.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { commentsPerPost?: unknown } | null;
  const n = body?.commentsPerPost;
  if (typeof n !== "number" || !Number.isInteger(n) || n < COMMENTS_PER_POST_MIN || n > COMMENTS_PER_POST_MAX) {
    return NextResponse.json({ error: `Pick ${COMMENTS_PER_POST_MIN} to ${COMMENTS_PER_POST_MAX}.` }, { status: 400 });
  }
  try {
    const by = await actingUserEmail();
    await setCommentsPerPost(n, by);
    await auditLog({ userEmail: by, action: "comment_strategy_comments_per_post", target: "comment strategy", newValue: { commentsPerPost: n } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Not saved" }, { status: 502 });
  }
}
