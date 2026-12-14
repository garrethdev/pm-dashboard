import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getAnalyticsRun, parseRunId } from "@/lib/data/robot-reports";

/**
 * GET /api/analytics-runs/:id — one Friday analytics run with its log, for the
 * Warmups page (Garreth, 2026-12-14). For a signed-in person, not the robot.
 * Fetched when a run is opened, because a log can be a megabyte.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;

  const { id: raw } = await params;
  const id = parseRunId(raw);
  if (id === null) return NextResponse.json({ error: "No such run." }, { status: 404 });

  try {
    const run = await getAnalyticsRun(id);
    if (!run) return NextResponse.json({ error: "No such run." }, { status: 404 });
    return NextResponse.json({ run });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "The run could not be read." },
      { status: 502 },
    );
  }
}
