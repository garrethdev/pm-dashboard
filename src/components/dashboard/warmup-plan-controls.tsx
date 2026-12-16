"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StatusPill, type PillTone } from "@/components/ui/pill";
import { DEVICE_INPUT } from "@/components/dashboard/device-fields";
import { cn } from "@/lib/utils";
import type { PlanStatus } from "@/lib/data/warmup-plan-rules";

export type PlanView =
  | { on: false; today: string }
  | ({ on: true; startedOn: string; wentLiveOn: string | null; postingPaused: boolean } & PlanStatus);

const STAGE: Record<PlanStatus["stage"], { label: string; tone: PillTone }> = {
  warming: { label: "Warming", tone: "info" },
  waiting: { label: "Waiting for warmups", tone: "warn" },
  due: { label: "Ready to go live", tone: "accent" },
  live: { label: "Live", tone: "ok" },
};

const WEEK: Record<1 | 2 | 3, string> = {
  1: "Week 1 · 1 post a day",
  2: "Week 2 · 2 posts a day",
  3: "Normal cadence",
};

/** "Dec 23" from YYYY-MM-DD, read as a calendar date (no time zone shift). */
function shortDay(day: string | null): string {
  if (!day) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T12:00:00Z`),
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-xs leading-4 text-text-muted">{label}</span>
      <span className="tnum truncate text-sm leading-5 font-semibold">{value}</span>
    </span>
  );
}

const BUTTON =
  "shrink-0 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-text-muted transition-colors hover:text-text-primary disabled:opacity-40";

/** The 7-day plan card's face and its buttons. Each press saves, then reads the page again. */
export function WarmupPlanControls({ profile, view }: { profile: string; view: PlanView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(view.on ? view.startedOn : view.today);

  async function send(action: "enrol" | "start" | "remove" | "go_live", startedOn?: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/accounts/warmup-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile, action, ...(startedOn ? { startedOn } : {}) }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? `That did not save (HTTP ${res.status}). Nothing was changed.`);
        return;
      }
      setEditing(false);
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  const dateInput = (
    <input
      type="date"
      value={day}
      onChange={(e) => setDay(e.target.value)}
      disabled={busy}
      aria-label="First day of the plan"
      className={cn(DEVICE_INPUT, "tnum w-40 py-1.5 sm:py-1.5")}
    />
  );

  return (
    <div className="flex w-full flex-col gap-3 rounded-card border border-border bg-card px-5 py-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="text-sm font-semibold">7-day warmup plan</span>
          {view.on && <StatusPill tone={STAGE[view.stage].tone}>{STAGE[view.stage].label}</StatusPill>}
        </span>
        {view.on && !busy && (
          <span className="flex items-center gap-2">
            {view.stage === "due" && (
              <button onClick={() => void send("go_live")} className={cn(BUTTON, "border-accent text-accent")}>
                Go live
              </button>
            )}
            {!view.wentLiveOn && !editing && (
              <button onClick={() => setEditing(true)} className={BUTTON}>
                Change start
              </button>
            )}
            <button onClick={() => void send("remove")} className={BUTTON}>
              Take off plan
            </button>
          </span>
        )}
      </div>

      {!view.on ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-text-muted">Not on the plan. First day:</span>
          {dateInput}
          <button disabled={busy || !day} onClick={() => void send("enrol", day)} className={BUTTON}>
            Put on 7-day plan
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Fact label="First day" value={shortDay(view.startedOn)} />
            <Fact label="Finished warmups" value={`${view.finished} / ${view.needed}`} />
            <Fact label="Go-live due" value={shortDay(view.dueOn)} />
            <Fact label="Went live" value={shortDay(view.wentLiveOn)} />
            <Fact label="Posting" value={view.postingWeek ? WEEK[view.postingWeek] : "Not yet"} />
          </div>
          {view.stage === "warming" && (
            <p className="text-xs text-text-muted">
              Goes live by itself on the morning of {shortDay(view.dueOn)} if it has {view.needed} finished warmups by
              then, otherwise the first working morning after it does.
            </p>
          )}
          {view.stage === "waiting" && (
            <p className="text-xs text-text-muted">
              Due since {shortDay(view.dueOn)}. It goes live by itself the first working morning it has {view.needed}{" "}
              finished warmups.
            </p>
          )}
          {view.stage === "due" && (
            <p className="text-xs text-text-muted">
              Goes live by itself the next working morning, or press Go live to start today.
            </p>
          )}
          {view.watchUntil && (
            <p className="text-xs text-text-muted">
              Views are checked every morning until {shortDay(view.watchUntil)}. If they collapse, posting pauses and
              the plan starts again.
            </p>
          )}
          {editing && (
            <div className="flex flex-wrap items-center gap-2">
              {dateInput}
              <button disabled={busy || !day} onClick={() => void send("start", day)} className={BUTTON}>
                Save
              </button>
              <button disabled={busy} onClick={() => setEditing(false)} className={BUTTON}>
                Cancel
              </button>
            </div>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-pill-red">
          {error}
        </p>
      )}
    </div>
  );
}
