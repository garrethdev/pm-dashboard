import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { addCommentStrategyWinner, seedPicksNow } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

const REFUSED = {
  already: "This post already has comments coming.",
  buying_off: "Auto-buy is off.",
  week_full: "This week already has its posts. Take one off first.",
} as const;

/**
 * POST /api/comment-strategy/winner — `{ id }`. Adds a post from Winning now
 * (2026-12-29): its comments are written, then wait on the To-do for approval
 * like any picked post's.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof body?.id !== "number" || !Number.isInteger(body.id)) return NextResponse.json({ error: "No such post." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    const result = await addCommentStrategyWinner(body.id, by);
    if (result !== "ok") return NextResponse.json({ error: REFUSED[result] }, { status: 409 });
    await auditLog({ userEmail: by, action: "comment_strategy_winner_add", target: `check ${body.id}`, newValue: { added: true } });
    await seedPicksNow();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Not saved" }, { status: 502 });
  }
}
