import { Suspense } from "react";
import { ACCOUNT_ID_COL, type AccountId } from "@/lib/data/account-id";
import { sbRest } from "@/lib/data/supabase";
import { getPlanStatus, todayET } from "@/lib/data/warmup-plans";
import { WarmupPlanControls, type PlanView } from "@/components/dashboard/warmup-plan-controls";

/**
 * The 7-day warmup plan on an account's page (Garreth's ticket, 2026-12-16):
 * whether it is on the plan, its first day, finished warmups so far out of 10,
 * when go-live is due, when it went live and which posting week it is in.
 * Puts it on or off the plan, moves the first day, and goes live.
 *
 * Instagram accounts on a phone only. Self-contained like the phone card: its
 * own small reads, and nothing at all if one fails (the table may not exist
 * yet before its migration is applied).
 */
async function WarmupPlanLive({ profile }: { profile: string }) {
  let account: { id: AccountId; platform: string | null; delivery_mode: string | null; posting_paused: boolean | null } | undefined;
  try {
    [account] = await sbRest<NonNullable<typeof account>[]>(
      `accounts?select=${ACCOUNT_ID_COL},platform,delivery_mode,posting_paused` +
        `&geelark_profile=eq.${encodeURIComponent(profile)}&is_active=eq.true&limit=1`,
    );
  } catch {
    return null;
  }
  if (!account || account.platform !== "instagram" || account.delivery_mode !== "manual") return null;

  let view: PlanView;
  try {
    const found = await getPlanStatus(account.id);
    view = found
      ? {
          on: true,
          startedOn: found.plan.startedOn,
          wentLiveOn: found.plan.wentLiveOn,
          ...found.status,
          postingPaused: account.posting_paused === true,
        }
      : { on: false, today: todayET() };
  } catch {
    return null;
  }
  return <WarmupPlanControls profile={profile} view={view} />;
}

export function WarmupPlanCard({ profile }: { profile: string }) {
  return (
    <Suspense fallback={null}>
      <WarmupPlanLive profile={profile} />
    </Suspense>
  );
}
