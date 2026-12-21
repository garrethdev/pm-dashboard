"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChatCircleDots, ExternalLink, Hourglass, Loader2 } from "@/components/ui/icons";
import { DashCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { StatusPill } from "@/components/ui/pill";
import { etDateTime, formatEtShort } from "@/lib/data/format";
import { nyDay, type CommentStrategySettings, type FirstHourCheck } from "@/lib/data/comment-strategy";
import { OUTLINE_BUTTON, compact, contentTypeLabel } from "@/components/comments/shared";

/**
 * Comment Strategy page, group 1 (CS-02/03/04): each Instagram post's first
 * hour against that account's usual, and the day's picks. Yurie can add or
 * take off a pick; the database holds the day to its limit.
 */
export function CommentStrategyView({ settings, checks }: { settings: CommentStrategySettings; checks: FirstHourCheck[] }) {
  const today = nyDay(new Date().toISOString());
  const picksToday = checks.filter((c) => c.picked && nyDay(c.postedAt) === today).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Strategy</h1>
          {!settings.startedAt ? (
            <StatusPill tone="gray">Off</StatusPill>
          ) : settings.buyingOn ? (
            <StatusPill tone="ok">Buying on</StatusPill>
          ) : (
            <StatusPill tone="info">Test weeks: buying off</StatusPill>
          )}
        </div>
        <Link href="/comment-generator" className={OUTLINE_BUTTON}>
          <ChatCircleDots className="size-4" /> Comment Generator
        </Link>
      </div>

      <DashCard
        title="First-hour checks"
        actions={
          <span className="text-xs text-text-muted tnum">
            Picked today {picksToday} of {settings.maxPicksPerDay}
          </span>
        }
      >
        {checks.length === 0 ? (
          <EmptyState icon={Hourglass}>No Instagram posts checked in the last 3 days.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
              <thead>
                <tr className="text-left text-xs text-text-muted">
                  <th className="w-36 pb-2 font-medium">Posted</th>
                  <th className="pb-2 font-medium">Account</th>
                  <th className="pb-2 font-medium">Content type</th>
                  <th className="w-24 pb-2 text-right font-medium">First hour</th>
                  <th className="w-20 pb-2 text-right font-medium">Usual</th>
                  <th className="w-[34%] pb-2 font-medium">Pick</th>
                  <th className="w-24 pb-2" />
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <CheckRow key={c.id} check={c} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>
    </div>
  );
}

function CheckRow({ check: c }: { check: FirstHourCheck }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setPick(pick: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comment-strategy/pick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, pick }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not saved");
    } finally {
      setBusy(false);
    }
  }

  return (
    <tr className="border-t border-border align-top">
      <td className="py-3 whitespace-nowrap text-text-muted tnum">{etDateTime(c.postedAt)}</td>
      <td className="py-3">
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <PlatformIcon platform="instagram" className="size-3.5 shrink-0" />
          <span className="truncate">{c.account}</span>
          {c.permalink && (
            <a href={c.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-text-muted hover:text-text-primary" aria-label="Open the post">
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </span>
      </td>
      <td className="truncate py-3 text-text-muted">{c.contentType ? contentTypeLabel(c.contentType) : "Not linked"}</td>
      <td className="py-3 text-right tnum">{c.status === "checked" ? compact(c.views) : "—"}</td>
      <td className="py-3 text-right text-text-muted tnum">{c.usualViews === null ? "—" : compact(c.usualViews)}</td>
      <td className="py-3">
        {c.status === "waiting" ? (
          <span className="flex items-center gap-2">
            <StatusPill tone="gray">Waiting</StatusPill>
            <span className="text-xs text-text-muted">checks at {formatEtShort(c.dueAt)}</span>
          </span>
        ) : c.status === "missed" ? (
          <span className="flex flex-col gap-1">
            <StatusPill tone="warn" className="self-start">Missed</StatusPill>
            {c.lastError && <span className="text-xs text-text-muted">{c.lastError}</span>}
          </span>
        ) : (
          <span className="flex flex-col gap-1">
            <span className="flex items-center gap-2">
              {c.picked ? <StatusPill tone="ok">Picked</StatusPill> : <StatusPill tone="gray">Not picked</StatusPill>}
              {c.override && <span className="text-xs text-text-muted">{c.override === "added" ? "added by hand" : "removed by hand"}</span>}
            </span>
            {c.pickReason && <span className="text-xs text-text-muted">{c.pickReason}</span>}
            {error && <span className="text-xs text-danger">{error}</span>}
          </span>
        )}
      </td>
      <td className="py-3 text-right">
        {c.status === "checked" && (
          <button type="button" disabled={busy} onClick={() => setPick(!c.picked)} className={OUTLINE_BUTTON}>
            {busy && <Loader2 className="size-3.5 animate-spin" />}
            {c.picked ? "Remove" : "Pick"}
          </button>
        )}
      </td>
    </tr>
  );
}
