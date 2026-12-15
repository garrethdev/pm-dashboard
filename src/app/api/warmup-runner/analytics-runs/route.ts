import { NextResponse } from "next/server";
import { writeAnalyticsRun } from "@/lib/data/robot-reports";
import { parseAnalyticsRun, readBody, requireRunnerToken, runnerFailure } from "@/lib/warmup-runner-api";

/**
 * POST /api/warmup-runner/analytics-runs — operation 16 (Garreth, 2026-12-14):
 * one phone's Friday analytics slot once over (finished, skipped or crashed),
 * each account's counts, and the slot's own log lines.
 *
 * { date, deviceId, planned, startedAt, endedAt, outcome, note, robotVersion,
 * accounts, log }. The same slot sent twice lands once.
 */
export async function POST(request: Request) {
  const denied = requireRunnerToken(request);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "The body is not JSON.", code: "invalid_body" }, { status: 400 });
  try {
    const result = await writeAnalyticsRun(parseAnalyticsRun(body));
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return runnerFailure(err);
  }
}
