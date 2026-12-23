import { sbRest } from "@/lib/data/supabase";

/**
 * "The robot's AI is out of credit" in the bell (2026-12-23).
 *
 * The warmup robot asks Claude, through OpenRouter, whether a video is on
 * topic, and how to get past a screen it does not know. When OpenRouter's
 * credit runs out every one of those calls fails, and by design a failed call
 * never stops a warmup: it carries on scrolling and says it finished. So the
 * credit ran out on 16 December and again on 22 December with nothing
 * anywhere saying so, and nothing was liked, saved or followed.
 *
 * Read from the warmup reports' own logs: OpenRouter's refusal says
 * "billing_error" (both of its wordings, "Insufficient credits" and "This
 * request requires more credits"). Only warmups that asked Claude anything
 * count: one that stopped before that says nothing either way.
 */

/** How far back the last warmup that asked Claude may be: over the day off. */
export const AI_CREDIT_LOOKBACK_HOURS = 72;
/** How many warmups back the start of it is looked for. */
export const AI_CREDIT_WARMUPS_BACK = 30;

export interface AskedWarmup {
  id: string;
  startedAt: string;
}

export interface AiCreditOut {
  /** The first warmup of the run whose AI was refused for credit. */
  since: string;
  sinceReportId: string;
  lastAt: string;
  warmups: number;
}

/**
 * Whether the credit is out: the newest warmup that asked Claude anything was
 * refused, and since when. `asked` newest first.
 */
export function aiCreditOut(asked: AskedWarmup[], refused: ReadonlySet<string>): AiCreditOut | null {
  const upTo = asked.findIndex((r) => !refused.has(r.id));
  const run = upTo === -1 ? asked : asked.slice(0, upTo);
  if (run.length === 0) return null;
  const first = run.at(-1)!;
  return { since: first.startedAt, sinceReportId: first.id, lastAt: run[0]!.startedAt, warmups: run.length };
}

/** Which of these reports' logs hold a refusal for credit. */
async function refusedAmong(ids: string[]): Promise<Set<string>> {
  const rows = await sbRest<{ id: number | string }[]>(
    `warmup_reports?select=id&id=in.(${ids.join(",")})&log=like.${encodeURIComponent("*billing_error*")}`,
  );
  return new Set(rows.map((r) => String(r.id)));
}

/** Reads the newest warmup first, and the ones before it only if that one was
 *  refused: the logs are long, and the bell is built once a minute. */
export async function getAiCreditOut(now: Date = new Date()): Promise<AiCreditOut | null> {
  const from = new Date(now.getTime() - AI_CREDIT_LOOKBACK_HOURS * 3_600_000).toISOString();
  const rows = await sbRest<{ id: number | string; started_at: string }[]>(
    `warmup_reports?select=id,started_at&claude_checks=gt.0&started_at=gte.${encodeURIComponent(from)}` +
      `&order=started_at.desc&limit=${AI_CREDIT_WARMUPS_BACK}`,
  );
  const asked = rows.map((r) => ({ id: String(r.id), startedAt: r.started_at }));
  if (asked.length === 0) return null;
  if ((await refusedAmong([asked[0]!.id])).size === 0) return null;
  return aiCreditOut(asked, await refusedAmong(asked.map((r) => r.id)));
}
