import { NextResponse } from "next/server";
import { writeRobotDay } from "@/lib/data/robot-reports";
import { parseRobotDay, readBody, requireRunnerToken, runnerFailure } from "@/lib/warmup-runner-api";

/**
 * POST /api/warmup-runner/robot-days — operation 15 (Garreth, 2026-12-14): the
 * robot's plan for the day, each time it makes one (every start and 00:05).
 *
 * { date, plannedAt, robotVersion, warmups, phones, analyticsSetting,
 * analyticsSlots }. Says on the dashboard whether the Friday analytics time is
 * set on the Air, without asking Yurie. The same plan sent twice lands once.
 */
export async function POST(request: Request) {
  const denied = requireRunnerToken(request);
  if (denied) return denied;
  const body = await readBody(request);
  if (!body) return NextResponse.json({ error: "The body is not JSON.", code: "invalid_body" }, { status: 400 });
  try {
    const result = await writeRobotDay(parseRobotDay(body));
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return runnerFailure(err);
  }
}
