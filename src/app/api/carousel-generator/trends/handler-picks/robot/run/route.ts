import { NextResponse } from "next/server";
import { requireSchedulerToken } from "@/server/carousel/machine";
import { processInbox, rescorePicks } from "@/server/trends/handler-picks";

/**
 * Daily, by the schedule in `vercel.json` (13:15 UTC, after the n8n robot
 * "Trends: Handler picks" at 07:30 New York): saves the Handler posts the
 * robot left in `handler_pick_inbox` as picks with their "fits us" score
 * (2026-12-02). `?rescore=1` instead re-scores every saved pick with the
 * current rules, for after they change. Demands CRON_SECRET.
 */
export async function GET(req: Request) {
  const denied = requireSchedulerToken(req);
  if (denied) return denied;
  try {
    const result = new URL(req.url).searchParams.get("rescore") === "1" ? await rescorePicks() : await processInbox();
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[handler-picks] run failed", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Saving the picks failed" }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
export const maxDuration = 300;
