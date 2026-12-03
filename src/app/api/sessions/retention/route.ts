import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { deleteOldSessionFrames } from "@/lib/data/phone-sessions";

/**
 * The daily clean-up of recorded session pictures (Garreth, 2026-12-03),
 * called by the schedule in `vercel.json`: deletes the pictures of sessions
 * older than 14 days and keeps the session rows. `?dry=1` counts and deletes
 * nothing. See deleteOldSessionFrames in src/lib/data/phone-sessions.ts.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  try {
    const report = await deleteOldSessionFrames({ dry });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[sessions-retention] run failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Run failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;
