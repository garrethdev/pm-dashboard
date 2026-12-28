"use client";

import { useCallback, useEffect, useState } from "react";
import { FleetDeepView } from "@/components/dashboard/fleet-deep-view";
import { DashCard } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { PlatformKey } from "@/lib/data/analytics";
import type { FleetDeep, FleetDeepSlices } from "@/lib/data/fleet-deep";
import { useDataRefresh } from "@/lib/refresh-bus";

async function readDeep(): Promise<FleetDeepSlices> {
  const res = await fetch("/api/analytics/deep", { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as { data?: FleetDeepSlices };
  if (!res.ok || !body.data) throw new Error(`analytics deep HTTP ${res.status}`);
  return body.data;
}

function DeepSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <div className="grid gap-3 xl:grid-cols-5">
        <div className="grid grid-cols-2 gap-3 xl:col-span-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-nested" />
          ))}
        </div>
        <Skeleton className="h-75 rounded-nested xl:col-span-3" />
      </div>
      <Skeleton className="h-80 rounded-card" />
    </div>
  );
}

/**
 * Loads the fleet's deep numbers when Deep is first pressed, so the Overview
 * never waits for them and a failed read cannot take the page down. One read
 * brings every platform, so the pills above switch at once.
 */
export function FleetDeepSide({ platform, demo }: { platform: PlatformKey; demo: FleetDeep | null }) {
  const [slices, setSlices] = useState<FleetDeepSlices | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (demo) return;
    try {
      const next = await readDeep();
      setSlices(next);
      setFailed(false);
    } catch (err) {
      console.error("fleet deep load failed", err);
      setFailed(true);
    }
  }, [demo]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the request answers
    void load();
  }, [load]);
  useDataRefresh(load);

  if (demo) return <FleetDeepView deep={demo} />;
  if (slices) return <FleetDeepView deep={slices[platform]} />;
  if (failed)
    return (
      <DashCard title="Deep">
        <p className="text-sm text-text-muted">The deep numbers could not be loaded. Press Refresh to try again.</p>
      </DashCard>
    );
  return <DeepSkeleton />;
}
