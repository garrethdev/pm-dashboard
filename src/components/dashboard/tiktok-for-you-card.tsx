import { DashCard } from "@/components/ui/card";
import { FOR_YOU_DAYS, getForYouCounts } from "@/lib/data/tiktok-for-you";
import { getFleet } from "@/lib/fleet-server";
import { upstreamMessage } from "@/lib/data/upstream-error";
import { cn } from "@/lib/utils";

/**
 * The Overview's count of last week's TikTok posts by TikTok's own verdict:
 * shown in For You, held back, labelled as AI (2026-12-11). The posts
 * themselves are in Analytics → All posts, filtered the same way.
 */
export async function TiktokForYouCard({ className }: { className?: string }) {
  const title = `TikTok For You, last ${FOR_YOU_DAYS} days`;
  let counts;
  try {
    counts = await getForYouCounts(await getFleet());
  } catch (err) {
    return (
      <DashCard title={title} viewAllHref="/analytics" className={className}>
        <p className="text-sm text-text-muted">{upstreamMessage(err, "The TikTok post data")}</p>
      </DashCard>
    );
  }

  return (
    <DashCard title={title} viewAllHref="/analytics" className={className}>
      <div className="grid grid-cols-3 gap-3">
        <Count label="Recommended" value={counts.recommended} tone="ok" />
        <Count label="Held back" value={counts.heldBack} tone={counts.heldBack > 0 ? "danger" : undefined} />
        <Count label="AI label" value={counts.aiLabel} tone={counts.aiLabel > 0 ? "warn" : undefined} />
      </div>
    </DashCard>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone?: "ok" | "danger" | "warn" }) {
  return (
    <div className="min-w-0">
      <p
        className={cn(
          "text-2xl font-semibold tnum",
          tone === "danger" ? "text-danger" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : "text-text-primary",
        )}
      >
        {value.toLocaleString("en-US")}
      </p>
      <p className="text-xs text-text-muted">{label}</p>
    </div>
  );
}
