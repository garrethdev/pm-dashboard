import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { isUuid } from "@/lib/data/comments";
import { regenerateCommentSets, wakeCommentWriter } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comments/regenerate — `{ setIds: string[], positions?: number[] }`.
 * Whole sets are written again; with one set and `positions`, only those
 * comments are (her reply comes after the last comment). A set already bought is left alone.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { setIds?: unknown; positions?: unknown } | null;
  const setIds = Array.isArray(body?.setIds) ? body.setIds.filter(isUuid).slice(0, 30) : [];
  if (setIds.length === 0) return NextResponse.json({ error: "Nothing to regenerate." }, { status: 400 });
  const positions = Array.isArray(body?.positions)
    ? [...new Set(body.positions.filter((p): p is number => Number.isInteger(p) && p >= 1 && p <= 31))]
    : [];
  if (positions.length && setIds.length !== 1) {
    return NextResponse.json({ error: "Pick comments from one post at a time." }, { status: 400 });
  }

  try {
    const by = await actingUserEmail();
    const queued = await regenerateCommentSets(setIds, positions.length ? positions : null);
    if (queued === 0) return NextResponse.json({ error: "These comments are bought or still being written." }, { status: 409 });
    const woke = await wakeCommentWriter();
    await auditLog({ userEmail: by, action: "comments_regenerate", target: setIds.join(","), newValue: { positions } });
    return NextResponse.json({ queued, woke });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The comments could not be queued" }, { status: 502 });
  }
}
