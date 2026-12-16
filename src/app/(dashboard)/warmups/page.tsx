import { Suspense } from "react";
import { redirect } from "next/navigation";
import { DashCard } from "@/components/ui/card";
import { PlanWeeksCard } from "@/components/dashboard/plan-weeks-card";
import { WarmupsView } from "@/components/dashboard/warmups-view";
import { getRobotPanel } from "@/lib/data/robot-reports";
import { upstreamMessage } from "@/lib/data/upstream-error";
import { getWarmupOverview } from "@/lib/data/warmup-overview";
import { getFleet } from "@/lib/fleet-server";
import WarmupsLoading from "./loading";

/** The `try` guards the read only — see the note in accounts/page.tsx. */
async function WarmupsLive() {
  // The robot's own reports are extra: if they cannot be read, the page
  // still shows the warmups, without that section.
  const robot = getRobotPanel().catch((err) => {
    console.error("reading the robot's plan and analytics runs failed:", err);
    return null;
  });
  let data;
  try {
    data = await getWarmupOverview();
  } catch (err) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-xl font-semibold">Warmups</h1>
        <DashCard title="Warmups">
          <p className="text-sm text-text-muted">{upstreamMessage(err, "The warmups")}</p>
        </DashCard>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <WarmupsView data={data} robot={await robot} />
      {/* New Instagram accounts by week (7-day warmup plan, 2026-12-16). */}
      <Suspense fallback={null}>
        <PlanWeeksCard />
      </Suspense>
    </div>
  );
}

/**
 * The warmup robot at a glance (Garreth, 2026-10-28). Physical only: the
 * robot works real phones, and the Cloud menu stays as it was. Everyone signed
 * in sees it.
 */
export default async function WarmupsPage() {
  if ((await getFleet()) !== "physical") redirect("/");
  return (
    <Suspense fallback={<WarmupsLoading />}>
      <WarmupsLive />
    </Suspense>
  );
}
