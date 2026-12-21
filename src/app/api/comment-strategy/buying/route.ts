import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { setCommentStrategyBuying } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comment-strategy/buying — `{ on }`. The off switch for buying
 * comments on picked posts (CS-06). Off stops new sets and new orders; sets
 * already bought are still checked.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "Say on or off." }, { status: 400 });
  try {
    const by = await actingUserEmail();
    await setCommentStrategyBuying(body.on, by);
    await auditLog({ userEmail: by, action: body.on ? "comment_strategy_buying_on" : "comment_strategy_buying_off", target: "comment strategy", newValue: { on: body.on } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The switch could not be saved" }, { status: 502 });
  }
}
