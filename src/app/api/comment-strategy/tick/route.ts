import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { runCommentStrategyTick } from "@/server/comment-strategy";

/**
 * The Comment Strategy first-hour check (CS-02), called every 10 minutes by
 * the schedule in `vercel.json` (the Pro plan allows that; the other jobs
 * there happen to be daily). Finds new Instagram posts, reads the
 * ones whose first hour is up, and reads posts again a day and a week later.
 * `?dry=1` reads everything and writes nothing. See src/server/comment-strategy.ts.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  try {
    const report = await runCommentStrategyTick({ dry });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[comment-strategy] tick failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Tick failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 120;
