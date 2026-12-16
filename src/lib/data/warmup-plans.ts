/**
 * The 7-day warmup plan's reads and writes (Garreth's ticket, 2026-12-16).
 * The rules, and why, are in warmup-plan-rules.ts.
 *
 * `warmup_plans` is service-role only (RLS on, no policies), so everything here
 * runs server-side with the service key. Reads are not cached: the account
 * page and the To-do list are written to while they are looked at.
 *
 * Only accounts with a row are on the plan. Nothing here reads or writes any
 * other account's settings.
 */
import { ACCOUNT_FK_COL, ACCOUNT_ID_COL, type AccountId } from "@/lib/data/account-id";
import { etDay } from "@/lib/data/auto-hold-rules";
import { sbRestAll } from "@/lib/data/supabase";
import { sbFetch } from "@/lib/data/warmup-sessions";
import type { TodoItem } from "@/lib/data/todo-placeholder";
import {
  finishedWarmups,
  firstFinishedDay,
  goLiveItem,
  planStatus,
  weeklyCounts,
  type PlanSession,
  type PlanStatus,
  type WeekCount,
} from "@/lib/data/warmup-plan-rules";

export interface WarmupPlan {
  id: number;
  accountId: AccountId;
  plan: "7_day";
  startedOn: string;
  wentLiveOn: string | null;
  createdAt: string;
  createdBy: string | null;
}

interface RawPlan {
  id: number;
  account_id: AccountId;
  plan: string;
  started_on: string;
  went_live_on: string | null;
  created_at: string;
  created_by: string | null;
}

const COLS = `id,${ACCOUNT_FK_COL},plan,started_on,went_live_on,created_at,created_by`;

function toPlan(r: RawPlan): WarmupPlan {
  return {
    id: r.id,
    accountId: r.account_id,
    plan: "7_day",
    startedOn: r.started_on,
    wentLiveOn: r.went_live_on,
    createdAt: r.created_at,
    createdBy: r.created_by,
  };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date written YYYY-MM-DD. */
export function validDay(d: unknown): d is string {
  if (typeof d !== "string" || !YMD.test(d)) return false;
  return new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
}

/** Today in New York, YYYY-MM-DD. */
export function todayET(now: Date = new Date()): string {
  return etDay(now);
}

async function readJson<T>(path: string, what: string): Promise<T> {
  const res = await sbFetch(path, {});
  if (!res.ok) throw new Error(`Couldn't read ${what} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

/** Every plan row, or those of the given accounts. */
export async function readPlans(accountIds?: AccountId[]): Promise<WarmupPlan[]> {
  if (accountIds && accountIds.length === 0) return [];
  const filter = accountIds ? `&account_id=in.(${accountIds.join(",")})` : "";
  const rows = await readJson<RawPlan[]>(`warmup_plans?select=${COLS}${filter}&order=id.asc`, "the warmup plans");
  return rows.map(toPlan);
}

export async function readPlan(accountId: AccountId): Promise<WarmupPlan | null> {
  return (await readPlans([accountId]))[0] ?? null;
}

/**
 * Each plan's finished warmups since its own start, by account. One read for
 * all of them, from the earliest start (a day early: started_on is a New York
 * date and started_at is UTC).
 */
export async function finishedSinceStart(plans: WarmupPlan[]): Promise<Map<AccountId, number>> {
  const out = new Map<AccountId, number>();
  if (plans.length === 0) return out;
  const earliest = plans.map((p) => p.startedOn).sort()[0]!;
  const from = new Date(Date.parse(`${earliest}T00:00:00Z`) - 86_400_000).toISOString();
  const rows = await sbRestAll<{ account_id: AccountId; started_at: string; minutes: number; session_no: number }>(
    `warmup_sessions?select=${ACCOUNT_FK_COL},started_at,minutes,session_no` +
      `&account_id=in.(${plans.map((p) => p.accountId).join(",")})&started_at=gte.${from}&order=started_at.asc`,
  );
  const byAccount = new Map<AccountId, PlanSession[]>();
  for (const r of rows) {
    const list = byAccount.get(r.account_id) ?? [];
    list.push({ startedAt: r.started_at, minutes: r.minutes, sessionNo: r.session_no });
    byAccount.set(r.account_id, list);
  }
  for (const p of plans) out.set(p.accountId, finishedWarmups(byAccount.get(p.accountId) ?? [], p.startedOn));
  return out;
}

/** One account's plan and where it stands today, or null when it is not on the plan. */
export async function getPlanStatus(
  accountId: AccountId,
  now: Date = new Date(),
): Promise<{ plan: WarmupPlan; status: PlanStatus } | null> {
  const plan = await readPlan(accountId);
  if (!plan) return null;
  const finished = (await finishedSinceStart([plan])).get(accountId) ?? 0;
  return { plan, status: planStatus(plan, finished, todayET(now)) };
}

/**
 * Today's go-live items, by account, for the To-do list: plan accounts not yet
 * live whose day 8 has come (ready, or waiting for warmups), and those that
 * went live today (set up the Facebook mirror).
 */
export async function readGoLiveItems(
  accounts: { id: AccountId; geelark_profile: string | null; platform: string | null }[],
  now: Date = new Date(),
): Promise<Map<AccountId, TodoItem>> {
  const out = new Map<AccountId, TodoItem>();
  const ig = accounts.filter((a) => a.platform === "instagram" && a.geelark_profile);
  if (ig.length === 0) return out;
  const today = todayET(now);
  const plans = (await readPlans(ig.map((a) => a.id))).filter((p) => !p.wentLiveOn || p.wentLiveOn === today);
  if (plans.length === 0) return out;
  const finished = await finishedSinceStart(plans);
  const profiles = new Map(ig.map((a) => [a.id, a.geelark_profile!]));
  for (const p of plans) {
    const status = planStatus(p, finished.get(p.accountId) ?? 0, today);
    const item = goLiveItem(p.accountId, profiles.get(p.accountId)!, status, p.wentLiveOn === today);
    if (item) out.set(p.accountId, item);
  }
  return out;
}

// ------------------------------------------------------------------ writes

async function write(path: string, init: RequestInit, what: string): Promise<void> {
  const res = await sbFetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", Prefer: "return=minimal", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Couldn't ${what} (HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}). Nothing was changed`);
  }
}

/** Put an account on the plan, day 1 = `startedOn`. */
export function enrolPlan(accountId: AccountId, startedOn: string, userEmail: string): Promise<void> {
  return write(
    "warmup_plans",
    {
      method: "POST",
      body: JSON.stringify({ account_id: accountId, started_on: startedOn, created_by: userEmail }),
    },
    "put the account on the 7-day plan",
  );
}

/** Move day 1. Only before going live (the route checks). */
export function setPlanStart(accountId: AccountId, startedOn: string): Promise<void> {
  return write(
    `warmup_plans?account_id=eq.${accountId}`,
    { method: "PATCH", body: JSON.stringify({ started_on: startedOn, updated_at: new Date().toISOString() }) },
    "change the plan's start date",
  );
}

/** Take an account off the plan. Its scheduler ramp goes back to the age ramp. */
export function removePlan(accountId: AccountId): Promise<void> {
  return write(`warmup_plans?account_id=eq.${accountId}`, { method: "DELETE" }, "take the account off the plan");
}

/** Record the go-live day. */
export function markPlanLive(accountId: AccountId, day: string): Promise<void> {
  return write(
    `warmup_plans?account_id=eq.${accountId}`,
    { method: "PATCH", body: JSON.stringify({ went_live_on: day, updated_at: new Date().toISOString() }) },
    "record the go-live day",
  );
}

/** Start the plan again from `day` (the plan_views hold). */
export function restartPlan(accountId: AccountId, day: string): Promise<void> {
  return write(
    `warmup_plans?account_id=eq.${accountId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ went_live_on: null, started_on: day, updated_at: new Date().toISOString() }),
    },
    "start the plan again",
  );
}

// ------------------------------------------------------------ weekly count

/**
 * The last 8 New York weeks for the Instagram accounts on the phones: how many
 * started warming (their first finished warmup), went live (their first
 * unpause in the dashboard's history), and were lost (banned).
 *
 * Gone live comes from the history (`dashboard_audit_log`, pause_toggle to
 * unpaused; going live writes one too, by itself or by the button), not from
 * the first post: the
 * first post lags the unpause by up to four days and some live accounts have
 * no post read yet (checked 2026-12-16). Every account made since September
 * was created paused, so its first unpause is its go-live.
 */
export async function readPlanWeeks(now: Date = new Date()): Promise<WeekCount[]> {
  const accounts = await sbRestAll<{ id: AccountId; geelark_profile: string | null; banned_at: string | null }>(
    `accounts?select=${ACCOUNT_ID_COL},geelark_profile,banned_at&platform=eq.instagram&delivery_mode=eq.manual&order=id.asc`,
  );
  if (accounts.length === 0) return weeklyCounts([], todayET(now));
  const ids = accounts.map((a) => a.id);
  const profiles = accounts.map((a) => a.geelark_profile).filter((p): p is string => Boolean(p));
  const [sessions, unpauses] = await Promise.all([
    sbRestAll<{ account_id: AccountId; started_at: string; minutes: number; session_no: number }>(
      `warmup_sessions?select=${ACCOUNT_FK_COL},started_at,minutes,session_no&account_id=in.(${ids.join(",")})&order=started_at.asc`,
    ),
    profiles.length === 0
      ? Promise.resolve([] as { target: string; at: string }[])
      : sbRestAll<{ target: string; at: string }>(
          `dashboard_audit_log?select=target,at&action=eq.pause_toggle&new_value->>posting_paused=eq.false` +
            `&target=in.${encodeURIComponent(`(${profiles.map((p) => `"${p}"`).join(",")})`)}&order=at.asc`,
        ),
  ]);
  const byAccount = new Map<AccountId, PlanSession[]>();
  for (const s of sessions) {
    const list = byAccount.get(s.account_id) ?? [];
    list.push({ startedAt: s.started_at, minutes: s.minutes, sessionNo: s.session_no });
    byAccount.set(s.account_id, list);
  }
  const firstUnpause = new Map<string, string>();
  for (const u of unpauses) if (!firstUnpause.has(u.target)) firstUnpause.set(u.target, etDay(new Date(u.at)));
  return weeklyCounts(
    accounts.map((a) => ({
      firstWarmup: firstFinishedDay(byAccount.get(a.id) ?? []),
      wentLive: a.geelark_profile ? (firstUnpause.get(a.geelark_profile) ?? null) : null,
      banned: a.banned_at ? etDay(new Date(a.banned_at)) : null,
    })),
    todayET(now),
  );
}
