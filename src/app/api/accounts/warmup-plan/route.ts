import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { ACCOUNTS_TAG, TODO_TAG } from "@/lib/data/cache";
import { accountDetailTag } from "@/lib/data/account-detail";
import { ACCOUNT_ID_COL, type AccountId } from "@/lib/data/account-id";
import { requireSession } from "@/lib/api-auth";
import { sbRest } from "@/lib/data/supabase";
import { endPlanHold } from "@/server/auto-holds";
import {
  enrolPlan,
  getPlanStatus,
  markPlanLive,
  readPlan,
  removePlan,
  setPlanStart,
  todayET,
  validDay,
} from "@/lib/data/warmup-plans";
import { actingUserEmail, auditLog, setPostingPaused, validProfile } from "@/lib/data/writes";

type Action = "enrol" | "start" | "remove" | "go_live";
const ACTIONS: readonly Action[] = ["enrol", "start", "remove", "go_live"];

interface AccountRow {
  id: AccountId;
  username: string | null;
  platform: string | null;
  is_active: boolean;
  posting_paused: boolean | null;
}

/**
 * POST /api/accounts/warmup-plan — the 7-day warmup plan on one account
 * (Garreth's ticket, 2026-12-16).
 *
 *   enrol    { profile, action, startedOn }  put it on the plan, day 1 = startedOn
 *   start    { profile, action, startedOn }  move day 1 (before going live only)
 *   remove   { profile, action }             take it off the plan
 *   go_live  { profile, action }             unpause posting and record today as
 *                                            the go-live day; only once it is due
 *                                            (day 8) and 10 warmups are finished
 *
 * Instagram accounts only: the plan is for Instagram. Every change is written
 * to the account's history.
 */
export async function POST(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  let body: { profile?: unknown; action?: unknown; startedOn?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  if (!validProfile(body.profile)) {
    return NextResponse.json({ error: "invalid profile" }, { status: 400 });
  }
  if (!ACTIONS.includes(body.action as Action)) {
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }
  const profile = body.profile;
  const action = body.action as Action;
  if ((action === "enrol" || action === "start") && !validDay(body.startedOn)) {
    return NextResponse.json({ error: "Pick the plan's first day." }, { status: 400 });
  }

  try {
    const userEmail = await actingUserEmail();
    const [account] = await sbRest<AccountRow[]>(
      `accounts?select=${ACCOUNT_ID_COL},username,platform,is_active,posting_paused` +
        `&geelark_profile=eq.${encodeURIComponent(profile)}&limit=1`,
    );
    if (!account) return NextResponse.json({ error: "account not found" }, { status: 404 });
    if (!account.is_active) {
      return NextResponse.json({ error: "This account is retired." }, { status: 409 });
    }
    if (account.platform !== "instagram") {
      return NextResponse.json({ error: "The 7-day plan is for Instagram accounts only." }, { status: 409 });
    }
    const plan = await readPlan(account.id);

    if (action === "enrol") {
      if (plan) return NextResponse.json({ error: "This account is already on the 7-day plan." }, { status: 409 });
      const startedOn = body.startedOn as string;
      await enrolPlan(account.id, startedOn, userEmail);
      await auditLog({
        userEmail,
        action: "warmup_plan_enrol",
        target: profile,
        newValue: { plan: "7_day", started_on: startedOn },
      });
    } else if (action === "start") {
      if (!plan) return NextResponse.json({ error: "This account is not on the 7-day plan." }, { status: 409 });
      if (plan.wentLiveOn) {
        return NextResponse.json({ error: "It has already gone live; the start date can no longer move." }, { status: 409 });
      }
      const startedOn = body.startedOn as string;
      await setPlanStart(account.id, startedOn);
      await auditLog({
        userEmail,
        action: "warmup_plan_start",
        target: profile,
        oldValue: { started_on: plan.startedOn },
        newValue: { started_on: startedOn },
      });
    } else if (action === "remove") {
      if (!plan) return NextResponse.json({ error: "This account is not on the 7-day plan." }, { status: 409 });
      await removePlan(account.id);
      await auditLog({
        userEmail,
        action: "warmup_plan_remove",
        target: profile,
        oldValue: { plan: "7_day", started_on: plan.startedOn, went_live_on: plan.wentLiveOn },
      });
    } else {
      const now = await getPlanStatus(account.id);
      if (!now) return NextResponse.json({ error: "This account is not on the 7-day plan." }, { status: 409 });
      const { status } = now;
      if (status.stage === "live") {
        return NextResponse.json({ error: "It has already gone live." }, { status: 409 });
      }
      if (status.stage === "warming") {
        return NextResponse.json({ error: `Not due yet: it can go live on ${status.dueOn}.` }, { status: 409 });
      }
      if (status.stage === "waiting") {
        return NextResponse.json(
          { error: `It needs ${status.needed} finished warmups to go live; it has ${status.finished}.` },
          { status: 409 },
        );
      }
      const day = todayET();
      // Unpause through the same write the pause switch uses, so the account's
      // note and history read the same way; then the go-live day, which the
      // scheduler counts its 1-a-day and 2-a-day weeks from.
      if (account.posting_paused !== false) await setPostingPaused(profile, false, userEmail);
      await markPlanLive(account.id, day);
      await auditLog({
        userEmail,
        action: "pause_toggle",
        target: profile,
        oldValue: { posting_paused: account.posting_paused },
        newValue: { posting_paused: false, via: "warmup_plan_go_live" },
      });
      await auditLog({
        userEmail,
        action: "warmup_plan_go_live",
        target: profile,
        oldValue: { started_on: plan!.startedOn, finished_warmups: status.finished },
        newValue: { went_live_on: day },
      });
      await endPlanHold(account.id, account.username);
    }

    revalidateTag(ACCOUNTS_TAG, { expire: 0 });
    revalidateTag(TODO_TAG, { expire: 0 });
    revalidateTag(accountDetailTag(profile), { expire: 0 });
    return NextResponse.json({ ok: true, profile, action });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "The 7-day plan could not be changed" },
      { status: 502 },
    );
  }
}
