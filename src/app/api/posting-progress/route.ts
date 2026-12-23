import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getPostingProgress, getWeeklyTarget, setWeeklyTarget } from "@/lib/data/posting-progress";
import { MAX_WEEKLY_TARGET, parseWeeklyTarget } from "@/lib/data/posting-progress-rules";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/** GET /api/posting-progress — today and this week against the target. */
export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  try {
    return NextResponse.json(await getPostingProgress());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "reading the posts failed" },
      { status: 502 },
    );
  }
}

/** POST /api/posting-progress — change the weekly target. Body: `{ target }`.
 *  It only moves the bars: the Smart Scheduler plans from its own limits. */
export async function POST(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  let body: { target?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const target = parseWeeklyTarget(body?.target);
  if (target === null) {
    return NextResponse.json(
      { error: `The target is a whole number from 1 to ${MAX_WEEKLY_TARGET}` },
      { status: 400 },
    );
  }

  try {
    const userEmail = await actingUserEmail();
    const before = await getWeeklyTarget();
    await setWeeklyTarget(target);
    await auditLog({
      userEmail,
      action: "weekly_post_target_change",
      target: "work_week",
      oldValue: { weekly_post_target: before },
      newValue: { weekly_post_target: target },
    });
    return NextResponse.json({ ok: true, target });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "saving the target failed" },
      { status: 502 },
    );
  }
}
