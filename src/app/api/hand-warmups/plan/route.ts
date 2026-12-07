import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { runHandWarmupPlanner } from "@/server/hand-warmups";

/**
 * The daily hand warm-up planner (Garreth, 2026-12-06), called by the
 * schedule in `vercel.json` after the auto-holds and the story planner.
 * Starts, steps and ends the multi-day runs and writes today's tasks.
 * `?dry=1` reads everything, writes nothing, and answers with what it would
 * have done. See src/server/hand-warmups.ts.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  try {
    const report = await runHandWarmupPlanner({ dry });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[hand-warmups] plan failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Run failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 120;
