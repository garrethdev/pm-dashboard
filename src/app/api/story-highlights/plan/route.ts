import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { runStoryPlanner } from "@/server/story-highlights";

/**
 * The daily Story/Highlight planner (Character 6, Garreth 2026-12-04), called
 * by the schedule in `vercel.json` just after the regular 01:15 ET hand-out.
 * Places today's and the next two working days' stories while there is stock.
 * `?dry=1` reads everything, writes nothing, and answers with what it would
 * have done. See src/server/story-highlights.ts.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  try {
    const report = await runStoryPlanner({ dry });
    return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[story-highlights] plan failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Run failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 120;
