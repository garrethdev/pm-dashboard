"use client";

import { useCallback, useEffect, useState } from "react";
import { TODO_SAVED_EVENT } from "@/components/dashboard/todo-board";
import { DashCard } from "@/components/ui/card";
import { CtaButton } from "@/components/ui/cta-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Gear, ListChecks, Loader2, X } from "@/components/ui/icons";
import {
  parseWeeklyTarget,
  weekAtRisk,
  type PeriodProgress,
  type PostingProgress,
} from "@/lib/data/posting-progress-rules";
import { cn } from "@/lib/utils";

type Period = "today" | "week";
const TITLE: Record<Period, string> = { today: "Today", week: "This week" };

/**
 * "Posting" on the Physical dashboard, over To-do (asked for 2026-12-23): how
 * many posts went out today and this week (Sunday to Saturday) against the
 * week's target. Today is measured against what is planned for the day. The
 * week turns red when it is heading for fewer posts than the target. Each card
 * opens the split by content type; the gear changes the target.
 *
 * A post ticked in To-do is counted here at once (TODO_SAVED_EVENT).
 */
export function PostingCard({ initial }: { initial: PostingProgress }) {
  // Kept with the server answer it was fetched over, so a page refresh wins.
  const [fetched, setFetched] = useState<{ over: PostingProgress; progress: PostingProgress } | null>(null);
  const progress = fetched?.over === initial ? fetched.progress : initial;
  const [open, setOpen] = useState<Period | "target" | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/posting-progress", { cache: "no-store" });
      if (res.ok) setFetched({ over: initial, progress: (await res.json()) as PostingProgress });
    } catch {
      // The numbers already shown stay; the next save or refresh tries again.
    }
  }, [initial]);

  useEffect(() => {
    const onSaved = () => void reload();
    window.addEventListener(TODO_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(TODO_SAVED_EVENT, onSaved);
  }, [reload]);

  const close = useCallback(() => setOpen(null), []);
  // Said only when the week is heading short.
  const warning = weekAtRisk(progress) ? `Heading for ${progress.expected!.toLocaleString("en-US")}` : null;

  return (
    <>
      <DashCard
        title="Posting"
        headerAction={
          <button
            type="button"
            onClick={() => setOpen("target")}
            aria-label="Change the posting target"
            title="Change target"
            className="flex size-7 items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-text-muted/50 hover:text-text-primary"
          >
            <Gear className="size-3.5" />
          </button>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          {(["today", "week"] as const).map((period) => (
            <Tile
              key={period}
              title={TITLE[period]}
              progress={progress[period]}
              warning={period === "week" ? warning : null}
              onOpen={() => setOpen(period)}
            />
          ))}
        </div>
      </DashCard>

      {(open === "today" || open === "week") && (
        <BreakdownModal
          title={TITLE[open]}
          progress={progress[open]}
          warning={open === "week" ? warning : null}
          onClose={close}
        />
      )}
      {open === "target" && (
        <TargetModal
          current={progress.weeklyTarget}
          onClose={close}
          onSaved={async () => {
            await reload();
            close();
          }}
        />
      )}
    </>
  );
}

const pctOf = (p: PeriodProgress) => (p.goal ? (p.posted / p.goal) * 100 : 0);

function Tile({
  title,
  progress,
  warning,
  onOpen,
}: {
  title: string;
  progress: PeriodProgress;
  warning: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="flex min-w-0 flex-col gap-3 rounded-nested border border-border bg-card-raised/60 p-3.5 text-left transition-colors hover:border-text-muted/50"
    >
      <span className="text-xs text-text-muted">{title}</span>
      <Amount progress={progress} warning={warning} />
      <TargetBar progress={progress} atRisk={warning !== null} />
    </button>
  );
}

function Amount({ progress, warning }: { progress: PeriodProgress; warning: string | null }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 tnum">
      <span className="text-2xl font-semibold text-text-primary">
        {progress.posted.toLocaleString("en-US")}
      </span>
      <span className="text-xs text-text-muted">
        {progress.goal === 0 ? "Nothing planned" : `of ${progress.goal.toLocaleString("en-US")}`}
      </span>
      {warning && <span className="text-xs text-danger">{warning}</span>}
    </span>
  );
}

/** Filled solid, unlike the Inventory bars: those mark a point on a scale,
 *  this is an amount done, and a faded start read as a chunk floating in the
 *  middle of the bar. */
function TargetBar({ progress, atRisk }: { progress: PeriodProgress; atRisk: boolean }) {
  const pct = Math.min(pctOf(progress), 100);
  return (
    <span className="mt-auto block h-3.5 shrink-0 w-full overflow-hidden rounded-[4px] bg-text-muted/20">
      <span
        className={cn("block h-full rounded-[4px]", pct >= 100 ? "bg-ok" : atRisk ? "bg-danger" : "bg-accent")}
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

/** The frame both dialogs share. Closes on the X, the backdrop and Escape. */
function Modal({
  title,
  className,
  busy = false,
  onClose,
  children,
}: {
  title: string;
  className: string;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={busy ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "flex max-h-[85vh] w-full flex-col rounded-card border border-border glass-overlay p-6",
          className,
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="-mx-6 -mt-6 mb-5 flex items-center justify-between gap-3 border-b border-border p-6">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="text-text-muted hover:text-text-primary disabled:opacity-50"
          >
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function BreakdownModal({
  title,
  progress,
  warning,
  onClose,
}: {
  title: string;
  progress: PeriodProgress;
  warning: string | null;
  onClose: () => void;
}) {
  // What is only still to go has nothing to show in these columns.
  const rows = progress.byType.filter((t) => t.posted + t.missed > 0);
  return (
    <Modal title={`Posting: ${title.toLowerCase()}`} className="max-w-lg" onClose={onClose}>
      <div className="mb-5 flex flex-col gap-3">
        <Amount progress={progress} warning={warning} />
        <TargetBar progress={progress} atRisk={warning !== null} />
      </div>

      <dl className="mb-5 grid grid-cols-3 gap-3">
        <Stat label="Missing links" value={progress.noLink} tone="text-warn" />
        <Stat label="Missed" value={progress.missed} tone="text-danger" />
        <Stat label="Still to go" value={progress.toGo} />
      </dl>

      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} compact>
          Nothing posted yet
        </EmptyState>
      ) : (
        <div className="-mr-3 min-h-0 overflow-y-auto pr-3">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-text-muted">
                <th className="pb-2 text-left font-medium">Content</th>
                <th className="w-16 pb-2 text-right font-medium">Posted</th>
                <th className="w-16 pb-2 text-right font-medium">No link</th>
                <th className="w-16 pb-2 text-right font-medium">Missed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tnum">
              {rows.map((t) => (
                <tr key={t.contentType}>
                  <td className="py-2.5 pr-2">{t.label}</td>
                  <td className="py-2.5 text-right font-medium">{t.posted}</td>
                  <td className={cn("py-2.5 text-right", t.noLink ? "text-warn" : "text-text-muted")}>
                    {t.noLink}
                  </td>
                  <td className={cn("py-2.5 text-right", t.missed ? "text-danger" : "text-text-muted")}>
                    {t.missed}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end rounded-nested border border-border bg-card-raised/60 p-3">
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className={cn("text-xl font-semibold tnum", value > 0 && tone ? tone : "text-text-primary")}>
        {value.toLocaleString("en-US")}
      </dd>
    </div>
  );
}

function TargetModal({
  current,
  onClose,
  onSaved,
}: {
  current: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState(String(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = parseWeeklyTarget(value === "" ? null : Number(value));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (target === null || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/posting-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? `Not saved (HTTP ${res.status}).`);
        return;
      }
      await onSaved();
    } catch {
      setError("Couldn't reach the server. Not saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Posting target" className="max-w-xs" busy={busy} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-xs text-text-muted">
          Posts a week
          <input
            type="text"
            inputMode="numeric"
            value={value}
            maxLength={4}
            disabled={busy}
            onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))}
            className="w-full rounded-nested border border-border bg-bg/60 px-3 py-2 text-sm text-text-primary outline-none tnum focus:border-accent"
          />
        </label>
        {error && <p className="rounded-nested bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end">
          <CtaButton type="submit" disabled={busy || target === null || target === current}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Save
          </CtaButton>
        </div>
      </form>
    </Modal>
  );
}
