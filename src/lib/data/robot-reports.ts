import { sbFetch } from "@/lib/data/warmup-sessions";
import { RunnerError } from "@/lib/data/warmup-runs";

/**
 * What the warmup robot tells the dashboard besides warmups (Garreth,
 * 2026-12-14): the day's plan (robot_days) and each phone's Friday analytics
 * slot (analytics_runs). Until now both lived only in the Air's log files, so
 * every question about the Friday analytics waited on Yurie sending a zip.
 */

export const ANALYTICS_LOG_MAX_CHARS = 1_000_000;
export const ANALYTICS_LOG_KEEP_DAYS = 30;

export interface AnalyticsSetting {
  day: string;
  window: [string, string] | null;
  warmupWindow: "1" | "2" | null;
  timezone: string | null;
  accounts: "all" | number;
}

export interface AnalyticsSlot {
  deviceId: string;
  startsAt: string;
  windowEnd: string;
  takesWindow: { from: string; to: string } | null;
}

export interface RobotDayInput {
  day: string;
  plannedAt: string;
  robotVersion: string;
  warmups: number;
  phones: string[];
  analyticsSetting: AnalyticsSetting | null;
  analyticsSlots: AnalyticsSlot[];
}

export interface RobotDay extends RobotDayInput {
  id: string;
}

export type AnalyticsRunOutcome = "finished" | "skipped" | "crashed";

/** One account in a slot, as the robot reports it. Kept as sent. */
export interface AnalyticsRunAccount {
  accountId: string | null;
  handle: string | null;
  platform: string | null;
  startedAt: string | null;
  endedAt: string | null;
  outcome: string | null;
  note: string | null;
  ended: string | null;
  posts: number;
  read: number;
  skipped: number;
  problems: number;
  screenshots: number;
  uploaded: number;
  viewers: string | null;
}

export interface AnalyticsRunInput {
  day: string;
  deviceId: string;
  planned: string;
  startedAt: string | null;
  endedAt: string;
  outcome: AnalyticsRunOutcome;
  note: string | null;
  robotVersion: string;
  accounts: AnalyticsRunAccount[];
  log: string | null;
}

export interface AnalyticsRun extends Omit<AnalyticsRunInput, "log"> {
  id: string;
  deviceName: string | null;
  hasLog: boolean;
  clearedAt: string | null;
}

export interface AnalyticsRunWithLog extends AnalyticsRun {
  log: string | null;
}

function pgCode(text: string): string | undefined {
  try {
    return (JSON.parse(text) as { code?: string }).code;
  } catch {
    return undefined;
  }
}

async function readJson<T>(path: string, what: string): Promise<T> {
  const res = await sbFetch(path, {});
  if (!res.ok) throw new Error(`Couldn't read ${what} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

async function insertOnce(
  table: string,
  row: Record<string, unknown>,
  what: string,
): Promise<{ id: string | null; alreadyReported: boolean }> {
  const res = await sbFetch(
    `${table}?select=id:id::text`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(row),
    },
    // No blind retry: the one-per rule makes a repeat harmless, but the robot
    // decides when to try again.
    0,
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const code = pgCode(text);
    if (code === "23505") return { id: null, alreadyReported: true };
    if (code === "23503") throw new RunnerError("That phone does not exist.", 409, "not_found");
    console.error(`writing ${what} rejected (HTTP ${res.status}):`, text.slice(0, 2000));
    throw new Error(`Saving ${what} failed (HTTP ${res.status}). Nothing was changed.`);
  }
  const rows = (await res.json()) as { id: string }[];
  return { id: rows[0]?.id ?? null, alreadyReported: false };
}

/** Operation 15: the day's plan. The same plan sent twice lands once. */
export function writeRobotDay(input: RobotDayInput) {
  return insertOnce(
    "robot_days",
    {
      day: input.day,
      planned_at: input.plannedAt,
      robot_version: input.robotVersion,
      warmups: input.warmups,
      phones: input.phones,
      analytics_setting: input.analyticsSetting,
      analytics_slots: input.analyticsSlots,
    },
    "the day's plan",
  );
}

/**
 * Empty the log of every analytics run that ended more than 30 days ago, as
 * warmup reports' diaries are. Never refuses the run that triggered it.
 */
export async function clearOldAnalyticsLogs(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - ANALYTICS_LOG_KEEP_DAYS * 86_400_000).toISOString();
  try {
    const res = await sbFetch(
      `analytics_runs?ended_at=lt.${encodeURIComponent(cutoff)}&has_log=is.true`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ log: null, cleared_at: now.toISOString() }),
      },
    );
    if (!res.ok) {
      console.error(`clearing old analytics logs rejected (HTTP ${res.status}):`, await res.text().catch(() => ""));
    }
  } catch (err) {
    console.error("clearing old analytics logs failed:", err);
  }
}

/** Operation 16: one phone's analytics slot. The same slot sent twice lands once. */
export async function writeAnalyticsRun(input: AnalyticsRunInput, now: Date = new Date()) {
  const result = await insertOnce(
    "analytics_runs",
    {
      day: input.day,
      device_id: input.deviceId,
      planned: input.planned,
      started_at: input.startedAt,
      ended_at: input.endedAt,
      outcome: input.outcome,
      note: input.note,
      robot_version: input.robotVersion,
      accounts: input.accounts,
      log: input.log,
    },
    "the analytics run",
  );
  if (!result.alreadyReported) await clearOldAnalyticsLogs(now);
  return result;
}

// --- For the dashboard's own screens -------------------------------------------

interface RawRobotDay {
  id: string;
  day: string;
  planned_at: string;
  robot_version: string;
  warmups: number;
  phones: string[];
  analytics_setting: AnalyticsSetting | null;
  analytics_slots: AnalyticsSlot[];
}

const DAY_COLS = "id:id::text,day,planned_at,robot_version,warmups,phones,analytics_setting,analytics_slots";

function toRobotDay(r: RawRobotDay): RobotDay {
  return {
    id: r.id,
    day: r.day,
    plannedAt: r.planned_at,
    robotVersion: r.robot_version,
    warmups: r.warmups,
    phones: r.phones,
    analyticsSetting: r.analytics_setting,
    analyticsSlots: r.analytics_slots,
  };
}

/** The robot's plans, newest first. */
export async function getRobotDays(limit = 20): Promise<RobotDay[]> {
  const rows = await readJson<RawRobotDay[]>(
    `robot_days?select=${DAY_COLS}&order=planned_at.desc&limit=${limit}`,
    "the robot's plans",
  );
  return rows.map(toRobotDay);
}

interface RawRun {
  id: string;
  day: string;
  device_id: string;
  planned: string;
  started_at: string | null;
  ended_at: string;
  outcome: AnalyticsRunOutcome;
  note: string | null;
  robot_version: string;
  accounts: AnalyticsRunAccount[];
  has_log: boolean;
  cleared_at: string | null;
  device: { name: string | null } | null;
}

/** Never `log`: read one run at a time. */
const RUN_COLS =
  "id:id::text,day,device_id:device_id::text,planned,started_at,ended_at,outcome,note," +
  "robot_version,accounts,has_log,cleared_at,device:devices(name)";

function toRun(r: RawRun): AnalyticsRun {
  return {
    id: r.id,
    day: r.day,
    deviceId: r.device_id,
    deviceName: r.device?.name ?? null,
    planned: r.planned,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    outcome: r.outcome,
    note: r.note,
    robotVersion: r.robot_version,
    accounts: r.accounts,
    hasLog: r.has_log,
    clearedAt: r.cleared_at,
  };
}

/** The Friday analytics slots, newest first. */
export async function getAnalyticsRuns(limit = 30): Promise<AnalyticsRun[]> {
  const rows = await readJson<RawRun[]>(
    `analytics_runs?select=${RUN_COLS}&order=ended_at.desc&limit=${limit}`,
    "the analytics runs",
  );
  return rows.map(toRun);
}

/** A run id from a URL or a tool: a positive whole number, kept as text. */
export function parseRunId(raw: unknown): string | null {
  return typeof raw === "string" && /^[1-9]\d{0,18}$/.test(raw) ? raw : null;
}

/** One analytics run with its log, or null when there is none. */
export async function getAnalyticsRun(id: string): Promise<AnalyticsRunWithLog | null> {
  const rows = await readJson<(RawRun & { log: string | null })[]>(
    `analytics_runs?select=${RUN_COLS},log&id=eq.${id}`,
    "the analytics run",
  );
  const r = rows[0];
  return r ? { ...toRun(r), log: r.log } : null;
}

/** What the Warmups page shows of the robot: its latest plan and the Friday runs. */
export interface RobotPanelData {
  latest: RobotDay | null;
  runs: AnalyticsRun[];
  /** Phone names by id, for the plan's slots. */
  phoneNames: Record<string, string>;
}

export async function getRobotPanel(): Promise<RobotPanelData> {
  const [days, runs, phones] = await Promise.all([
    getRobotDays(1),
    getAnalyticsRuns(12),
    readJson<{ id: string; name: string | null }[]>("devices?select=id:id::text,name", "the phones"),
  ]);
  return {
    latest: days[0] ?? null,
    runs,
    phoneNames: Object.fromEntries(phones.flatMap((p) => (p.name ? [[p.id, p.name]] : []))),
  };
}
