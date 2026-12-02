import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { queueWeeklyHandles } from "@/server/trends/handler-picks";

/**
 * Fridays, by the schedule in `vercel.json` (11:00 UTC): finds this week's
 * "best viral slideshow hooks" post by Handler or its founder on X and queues
 * the TikTok accounts it names in `handler_pick_inbox`, for the n8n robot to
 * look up in Handler (2026-12-02). `post` is null when there is none from the
 * last ten days. 1 ScrapeCreators credit a call. Demands CRON_SECRET.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await queueWeeklyHandles(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[handler-picks] weekly post failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Reading the weekly post failed" }, { status: 502 });
  }
}

export const dynamic = "force-dynamic";
