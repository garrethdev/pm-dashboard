import { revalidateTag } from "next/cache";
import { TODO_TAG } from "@/lib/data/cache";
import { ACCOUNT_FK_COL, ACCOUNT_ID_COL } from "@/lib/data/account-id";
import { sbRestAll } from "@/lib/data/supabase";
import { sbFetch } from "@/lib/data/warmup-sessions";
import { getDaysOff, etDay } from "@/lib/data/work-week";
import { insertNotification } from "@/lib/data/notifications";
import { addDays } from "@/lib/data/story-highlight-rules";
import { RUN_TABLE, TASK_TABLE } from "@/lib/data/hand-warmups";
import {
  DAILY_TASK_CAP,
  fitUnderCap,
  severityRank,
  RUN_DAYS,
  SIGNAL_LOOKBACK_DAYS,
  blockedActions,
  chooseNewRuns,
  planDay,
  stepRun,
  type AccountSignal,
  type AccountState,
  type Action,
  type Creator,
  type CreatorHistory,
  type EndedRun,
  type PlanContext,
  type Platform,
  type RunOutcome,
  type RunReason,
  type RunState,
  type TaskSpec,
  type TaskStatus,
} from "@/lib/data/hand-warmup-rules";

/**
 * The hand warm-up planner (Garreth, 2026-12-06), run daily by the schedule
 * in vercel.json after the auto-holds and the story planner, and by hand with
 * `?dry=1` to see what it would do. Rules: src/lib/data/hand-warmup-rules.ts.
 *
 * It only READS the verdicts: v_account_health_v3 (the shared row the
 * dashboard and the n8n View-Collapse Detector use), account_auto_holds and
 * the accounts. It never pauses, unpauses or retires an account, and never
 * touches the Smart Scheduler, the posting caps or the robot's warmups.
 *
 * It also reads what people have seen on each account (v_account_signals:
 * notes with ticks, and tasks skipped with a reason, Garreth 2026-12-15), and
 * leaves out the actions those rule out (blockedActions in the rules file).
 * Each run, in order:
 *  1. Every open run takes its step: carry over, plan its next day, or end.
 *     A run that ends still flagged goes to the bell.
 *  2. New runs start for the worst-off accounts, up to six open at once, and
 *     their first day is planned at once.
 */

interface AccountRow {
  id: string;
  username: string | null;
  geelark_profile: string | null;
  platform: string | null;
  is_active: boolean | null;
  banned_at: string | null;
  delivery_mode: string | null;
  device_id: number | null;
}

interface RunRow {
  id: number;
  account_id: string;
  reason: RunReason;
  days_planned: number;
  current_day: number;
  healthy_checks: number;
  checked_on: string | null;
}

interface TaskRow {
  id: number;
  run_id: number;
  account_id: string;
  day_no: number;
  due_date: string;
  status: TaskStatus;
  action: Action;
  creator_id: number | null;
}

export interface HandPlanReport {
  dry: boolean;
  today: string;
  openBefore: number;
  ended: { accountId: string; username: string | null; outcome: RunOutcome }[];
  started: { accountId: string; username: string | null; reason: RunReason }[];
  planned: { accountId: string; username: string | null; dayNo: number; tasks: TaskSpec[] }[];
  waiting: { accountId: string; username: string | null; why: string }[];
  /** Actions left out because of what people saw on the account. */
  blocked: { accountId: string; username: string | null; actions: Action[]; why: string[] }[];
  expiredTasks: number;
  creatorsOnList: { instagram: number; facebook: number };
}

async function write(path: string, method: "PATCH" | "POST", body: unknown): Promise<unknown[]> {
  const res = await sbFetch(path, {
    method,
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`hand warm-up write failed (HTTP ${res.status}): ${await res.text().catch(() => "")}`);
  return (await res.json()) as unknown[];
}

export async function runHandWarmupPlanner(opts: { dry?: boolean; now?: Date } = {}): Promise<HandPlanReport> {
  const dry = opts.dry === true;
  const now = opts.now ?? new Date();
  const today = etDay(now);

  const [daysOff, accountRows, healthRows, holdRows, openRuns, endedRows, creatorRows, followRows, handedRows, signalRows] =
    await Promise.all([
      getDaysOff(),
      sbRestAll<AccountRow>(
        `accounts?select=${ACCOUNT_ID_COL},username,geelark_profile,platform,is_active,banned_at,delivery_mode,device_id` +
          "&platform=in.(instagram,facebook)",
      ),
      sbRestAll<{ id: string; health: string | null; days_since_warmup: number | null }>(
        "v_account_health_v3?select=id:id::text,health,days_since_warmup&platform=in.(instagram,facebook)",
      ),
      sbRestAll<{ account_id: string }>(`account_auto_holds?select=${ACCOUNT_FK_COL}&ended_at=is.null`),
      sbRestAll<RunRow>(
        `${RUN_TABLE}?select=id,${ACCOUNT_FK_COL},reason,days_planned,current_day,healthy_checks,checked_on` +
          "&ended_at=is.null&order=id.asc",
      ),
      sbRestAll<{ account_id: string; outcome: RunOutcome; ended_at: string }>(
        `${RUN_TABLE}?select=${ACCOUNT_FK_COL},outcome,ended_at&ended_at=gte.${addDays(today, -21)}`,
      ),
      sbRestAll<{ id: number; platform: string; handle: string; display_name: string | null; followers: number }>(
        "follow_creators?select=id,platform,handle,display_name,followers&retired_at=is.null&platform=in.(instagram,facebook)",
      ),
      sbRestAll<{ creator_id: number; account_id: string }>(
        `creator_follows?select=creator_id,${ACCOUNT_FK_COL}&order=followed_at.asc`,
      ),
      sbRestAll<{ creator_id: number; account_id: string }>(
        `${TASK_TABLE}?select=creator_id,${ACCOUNT_FK_COL}&action=eq.follow&creator_id=not.is.null`,
      ),
      // Notes and skipped tasks, as far back as any rule looks (a day extra
      // for the time zone: the rule itself counts New York days).
      sbRestAll<{ account_id: string; at: string; kind: string; label: string | null; tags: string[] | null }>(
        `v_account_signals?select=${ACCOUNT_FK_COL},at,kind,label,tags` +
          "&kind=in.(observation,issue,task_skipped)" +
          `&at=gte.${addDays(today, -(SIGNAL_LOOKBACK_DAYS + 1))}`,
      ),
    ]);

  const runTasks =
    openRuns.length === 0
      ? []
      : await sbRestAll<TaskRow>(
          `${TASK_TABLE}?select=id,run_id,${ACCOUNT_FK_COL},day_no,due_date,status,action,creator_id` +
            `&run_id=in.(${openRuns.map((r) => r.id).join(",")})&order=id.asc`,
        );

  // ---- What the rules read about each account.
  const health = new Map(healthRows.map((h) => [h.id, h]));
  const holds = new Set(holdRows.map((h) => h.account_id));
  const accountById = new Map(accountRows.map((a) => [a.id, a]));
  const stateOf = (id: string): AccountState => {
    const a = accountById.get(id);
    const h = health.get(id);
    return {
      id,
      platform: a?.platform ?? null,
      is_active: a?.is_active ?? false,
      banned: !a || a.banned_at !== null,
      delivery_mode: a?.delivery_mode ?? null,
      device_id: a?.device_id ?? null,
      health: h?.health ?? null,
      days_since_warmup: h?.days_since_warmup ?? null,
      hasOpenHold: holds.has(id),
    };
  };
  const name = (id: string) => accountById.get(id)?.username ?? null;

  // ---- What people have seen on each account, and what it rules out today.
  const signals = new Map<string, AccountSignal[]>();
  for (const r of signalRows) {
    const day = etDay(new Date(r.at));
    const list = signals.get(r.account_id) ?? [];
    if (r.kind === "task_skipped") {
      const reason = r.tags?.[0];
      if (reason && r.label) list.push({ kind: "skip", day, reason, action: r.label as Action });
    } else if (r.tags && r.tags.length > 0) {
      list.push({ kind: "note", day, tags: r.tags });
    }
    signals.set(r.account_id, list);
  }
  const blockedFor = new Map<string, Map<Action, string>>();
  for (const [id, list] of signals) {
    const b = blockedActions(list, today);
    if (b.size > 0) blockedFor.set(id, b);
  }
  const blocked = (id: string): ReadonlySet<Action> => new Set(blockedFor.get(id)?.keys() ?? []);

  // ---- What the planner knows about creators.
  const creators: Creator[] = creatorRows.map((c) => ({
    id: c.id,
    platform: c.platform,
    handle: c.handle,
    displayName: c.display_name,
    followers: c.followers,
  }));
  const fleetFollows = new Map<number, number>();
  const followedBy = new Map<string, number[]>();
  for (const f of followRows) {
    fleetFollows.set(f.creator_id, (fleetFollows.get(f.creator_id) ?? 0) + 1);
    const list = followedBy.get(f.account_id) ?? [];
    list.push(f.creator_id);
    followedBy.set(f.account_id, list);
  }
  const handedBy = new Map<string, Set<number>>();
  for (const t of handedRows) {
    const set = handedBy.get(t.account_id) ?? new Set<number>();
    set.add(t.creator_id);
    handedBy.set(t.account_id, set);
  }
  const ctx: PlanContext = {
    creators,
    fleetFollows,
    takenToday: new Set(
      runTasks.filter((t) => t.due_date === today && t.action === "follow" && t.creator_id !== null).map((t) => t.creator_id!),
    ),
  };
  const historyFor = (accountId: string, runId: number | null): CreatorHistory => {
    const used = new Map<number, number>();
    for (const t of runTasks) {
      if (t.run_id === runId && t.creator_id !== null) used.set(t.creator_id, (used.get(t.creator_id) ?? 0) + 1);
    }
    return {
      followed: followedBy.get(accountId) ?? [],
      handedForFollow: new Set(handedBy.get(accountId) ?? []),
      usedInRun: used,
    };
  };

  const report: HandPlanReport = {
    dry,
    today,
    openBefore: openRuns.length,
    ended: [],
    started: [],
    planned: [],
    waiting: [],
    blocked: [...blockedFor].map(([id, b]) => ({
      accountId: id,
      username: name(id),
      actions: [...b.keys()],
      why: [...new Set(b.values())],
    })),
    expiredTasks: 0,
    creatorsOnList: {
      instagram: creators.filter((c) => c.platform === "instagram").length,
      facebook: creators.filter((c) => c.platform === "facebook").length,
    },
  };

  const runUpdates: { id: number; body: Record<string, unknown> }[] = [];
  const expire: number[] = [];
  const inserts: { run: RunRow | null; accountId: string; reason: RunReason; dayNo: number; tasks: TaskSpec[] }[] = [];
  const stillOpen = new Set<string>();
  const wantsDay: { run: RunRow; dayNo: number; tasks: TaskSpec[]; body: Record<string, unknown> }[] = [];

  // What is already on today's list: every task still open (rolled over or
  // due today) and every task of today already ticked. The cap counts them all.
  let used = runTasks.filter((t) => t.status === "todo" || t.due_date === today).length;

  // ---- 1. Every open run takes its step.
  for (const run of openRuns) {
    const account = stateOf(run.account_id);
    const state: RunState = {
      id: run.id,
      accountId: run.account_id,
      reason: run.reason,
      daysPlanned: run.days_planned,
      currentDay: run.current_day,
      healthyChecks: run.healthy_checks,
      checkedOn: run.checked_on,
    };
    const dayTasks = runTasks
      .filter((t) => t.run_id === run.id && t.day_no === run.current_day)
      .map((t) => ({ id: t.id, dayNo: t.day_no, dueDate: t.due_date, status: t.status }));
    const step = stepRun(state, account, dayTasks, today, daysOff);
    expire.push(...step.expire);
    const body: Record<string, unknown> = { healthy_checks: step.healthyChecks, checked_on: today };

    if (step.kind === "end") {
      body.ended_at = now.toISOString();
      body.outcome = step.outcome;
      report.ended.push({ accountId: run.account_id, username: name(run.account_id), outcome: step.outcome });
    } else if (step.kind === "plan") {
      stillOpen.add(run.account_id);
      const tasks = planDay(
        step.dayNo,
        run.reason,
        account.platform as Platform,
        historyFor(run.account_id, run.id),
        ctx,
        blocked(run.account_id),
      );
      wantsDay.push({ run, dayNo: step.dayNo, tasks, body });
    } else {
      stillOpen.add(run.account_id);
      report.waiting.push({
        accountId: run.account_id,
        username: name(run.account_id),
        why: dayTasks.some((t) => t.dueDate === today) ? "today already planned" : "yesterday's tasks still open",
      });
    }
    runUpdates.push({ id: run.id, body });
  }

  // ---- 2. Runs already going get the day's room first, worst reason first.
  // A day that does not fit waits for a later day, whole.
  wantsDay.sort((a, b) => severityRank(a.run.reason) - severityRank(b.run.reason) || a.run.id - b.run.id);
  const fits = fitUnderCap(wantsDay.map((w) => w.tasks.length), used);
  wantsDay.forEach((w, i) => {
    if (fits[i]) {
      w.body.current_day = w.dayNo;
      used += w.tasks.length;
      inserts.push({ run: w.run, accountId: w.run.account_id, reason: w.run.reason, dayNo: w.dayNo, tasks: w.tasks });
    } else {
      report.waiting.push({ accountId: w.run.account_id, username: name(w.run.account_id), why: "no room on today's list" });
    }
  });

  // ---- 3. New runs for the worst-off accounts, in whatever room is left.
  const ended: EndedRun[] = [
    ...endedRows.map((r) => ({ accountId: r.account_id, outcome: r.outcome, endedOn: etDay(new Date(r.ended_at)) })),
    ...report.ended.map((r) => ({ accountId: r.accountId, outcome: r.outcome, endedOn: today })),
  ];
  const candidates = accountRows.map((a) => stateOf(a.id));
  for (const { account, reason } of chooseNewRuns(candidates, stillOpen, ended, today, daysOff)) {
    if (used >= DAILY_TASK_CAP) break;
    const tasks = planDay(1, reason, account.platform as Platform, historyFor(account.id, null), ctx, blocked(account.id));
    // Everything ruled out by what was seen on it: no run today, rather than
    // a run that starts with nothing to do.
    if (tasks.length === 0) {
      report.waiting.push({ accountId: account.id, username: name(account.id), why: "every task ruled out by a note" });
      continue;
    }
    if (!fitUnderCap([tasks.length], used)[0]) continue;
    used += tasks.length;
    inserts.push({ run: null, accountId: account.id, reason, dayNo: 1, tasks });
    report.started.push({ accountId: account.id, username: name(account.id), reason });
  }

  report.planned = inserts.map((i) => ({ accountId: i.accountId, username: name(i.accountId), dayNo: i.dayNo, tasks: i.tasks }));
  report.expiredTasks = expire.length;
  if (dry) return report;

  // ---- Writes. Expire first, so a carried-over day is closed before the next one opens.
  if (expire.length > 0) {
    await write(`${TASK_TABLE}?id=in.(${expire.join(",")})&status=eq.todo`, "PATCH", {
      status: "expired",
      updated_at: now.toISOString(),
    });
  }
  for (const u of runUpdates) {
    await write(`${RUN_TABLE}?id=eq.${u.id}&ended_at=is.null`, "PATCH", { ...u.body, updated_at: now.toISOString() });
  }
  for (const i of inserts) {
    let runId = i.run?.id ?? null;
    if (runId === null) {
      const h = health.get(i.accountId);
      try {
        const rows = (await write(RUN_TABLE, "POST", {
          account_id: i.accountId,
          reason: i.reason,
          evidence: { health: h?.health ?? null, days_since_warmup: h?.days_since_warmup ?? null, hold: holds.has(i.accountId) },
          started_on: today,
          days_planned: RUN_DAYS[i.reason],
          current_day: 1,
          checked_on: today,
        })) as { id: number }[];
        runId = rows[0]?.id ?? null;
      } catch (err) {
        // The one-open-run index refuses a second start at the same moment.
        console.error("[hand-warmups] run refused", i.accountId, err);
        continue;
      }
    }
    if (runId === null || i.tasks.length === 0) continue;
    await write(
      TASK_TABLE,
      "POST",
      i.tasks.map((t) => ({
        run_id: runId,
        account_id: i.accountId,
        day_no: i.dayNo,
        position: t.position,
        due_date: today,
        action: t.action,
        creator_id: t.creatorId,
        creator_handle: t.creatorHandle,
      })),
    );
  }

  // A run that ends still flagged is Garreth's call, never Yurie's.
  for (const e of report.ended.filter((r) => r.outcome === "no_recovery")) {
    const profile = accountById.get(e.accountId)?.geelark_profile ?? undefined;
    await insertNotification({
      type: "hand_warmup",
      severity: "warning",
      title: `${e.username ?? profile ?? e.accountId}: hand warm-up finished with no recovery`,
      body: "Five working days of hand warm-up and the views are still down. Decide whether to keep it, rest it or retire it.",
      target: profile,
      meta: { accountId: e.accountId, outcome: e.outcome },
    }).catch((err) => console.error("[hand-warmups] notice failed", err));
  }

  revalidateTag(TODO_TAG, { expire: 0 });
  return report;
}
