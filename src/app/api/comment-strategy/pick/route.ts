import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { setCommentStrategyPick } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comment-strategy/pick — `{ id, pick }`. Yurie adds a post to the
 * day's picks or takes one off (CS-03). At most the day's limit stay picked.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { id?: unknown; pick?: unknown } | null;
  if (typeof body?.id !== "number" || !Number.isInteger(body.id) || typeof body.pick !== "boolean") {
    return NextResponse.json({ error: "No such post." }, { status: 400 });
  }
  try {
    const by = await actingUserEmail();
    const result = await setCommentStrategyPick(body.id, body.pick, by);
    if (result === "day_full") return NextResponse.json({ error: "That day already has its picks. Take one off first." }, { status: 409 });
    if (result === "not_checked") return NextResponse.json({ error: "This post has no first-hour reading yet." }, { status: 409 });
    await auditLog({ userEmail: by, action: body.pick ? "comment_strategy_pick_add" : "comment_strategy_pick_remove", target: `check ${body.id}`, newValue: { pick: body.pick } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The pick could not be saved" }, { status: 502 });
  }
}
