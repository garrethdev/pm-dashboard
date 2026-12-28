import { getFleet } from "@/lib/fleet-server";
import { DashCard } from "@/components/ui/card";
import { AnalyticsView } from "@/components/dashboard/analytics-charts";
import { getAnalytics } from "@/lib/data/analytics";
import { SAMPLE_FLEET_DEEP } from "@/lib/data/fleet-deep";

/*
 * Analytics — the web version of the weekly combined IG + TikTok report.
 * Every figure is live from Supabase; the per-account verdicts are the same
 * v_account_health_v3 rows the Accounts table renders. The platform switcher
 * picks a pre-computed slice rather than recombining numbers client-side —
 * a median cannot be derived from two platform medians.
 *
 * The <h1> lives only in AnalyticsView, never in the Suspense fallback: two
 * headings for the same page, one inside the boundary and one outside, left
 * the fallback mounted next to the resolved tree and that subtree never
 * finished hydrating (the platform pills rendered but did nothing).
 */

/** `?deep=demo` draws the fleet's Deep side on made-up numbers; the real ones are asked for when Deep is pressed (DA-10). */
async function AnalyticsLive({ demoDeep }: { demoDeep: boolean }) {
  let data;
  let fleet;
  try {
    fleet = await getFleet();
    ({ data } = await getAnalytics("7d", "all", fleet));
  } catch (err) {
    return (
      <DashCard title="Analytics">
        <p className="text-sm text-text-muted">
          Supabase unreachable: {err instanceof Error ? err.message : "unknown error"}
        </p>
      </DashCard>
    );
  }
  return <AnalyticsView initial={data} fleet={fleet} demoDeep={demoDeep ? SAMPLE_FLEET_DEEP : null} />;
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ deep?: string }> }) {
  const demoDeep = (await searchParams).deep === "demo";
  return (
    <div className="flex flex-col gap-3">
      <AnalyticsLive demoDeep={demoDeep} />
    </div>
  );
}
