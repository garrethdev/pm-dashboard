import { DashCard } from "@/components/ui/card";
import { readPlanWeeks } from "@/lib/data/warmup-plans";
import { WEEKLY_GO_LIVE_TARGET } from "@/lib/data/warmup-plan-rules";
import { cn } from "@/lib/utils";

function weekLabel(monday: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${monday}T12:00:00Z`),
  );
}

/**
 * New Instagram accounts, week by week (7-day warmup plan, 2026-12-16): how
 * many started warming, went live and were lost in each of the last 8 New
 * York weeks (Monday to Sunday), against the goal of 4 to 5 going live a week.
 * Instagram accounts on the phones only. Nothing at all if the read fails: it
 * is a side panel on a page about something else.
 */
export async function PlanWeeksCard() {
  let weeks;
  try {
    weeks = await readPlanWeeks();
  } catch (err) {
    console.error("reading the weekly new-account count failed:", err);
    return null;
  }
  const { min, max } = WEEKLY_GO_LIVE_TARGET;

  return (
    <DashCard title="New Instagram accounts by week">
      <p className="mb-3 text-xs text-text-muted">
        Goal: {min} to {max} gone live a week. Started = first finished warmup; gone live = first time posting was
        unpaused; lost = banned. Instagram accounts on the phones, New York weeks from Monday.
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-text-muted">
            <th className="py-1.5 font-medium">Week of</th>
            <th className="py-1.5 text-right font-medium">Started warming</th>
            <th className="py-1.5 text-right font-medium">Gone live</th>
            <th className="py-1.5 text-right font-medium">Lost</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={w.weekOf} className="border-t border-border/60">
              <td className="py-1.5">
                {weekLabel(w.weekOf)}
                {i === 0 && <span className="ml-1.5 text-xs text-text-muted">this week</span>}
              </td>
              <td className="tnum py-1.5 text-right">{w.started}</td>
              <td
                className={cn(
                  "tnum py-1.5 text-right font-semibold",
                  w.wentLive >= min ? "text-ok" : "text-text-muted",
                )}
              >
                {w.wentLive}
              </td>
              <td className={cn("tnum py-1.5 text-right", w.lost > 0 ? "text-pill-red" : "text-text-muted")}>
                {w.lost}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DashCard>
  );
}
