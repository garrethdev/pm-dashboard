"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Loader2, Robot, X } from "@/components/ui/icons";
import { StatusPill, type PillTone } from "@/components/ui/pill";
import { LEVEL_CLASS } from "@/components/dashboard/warmup-report-log";
import { formatEtDate, formatEtShort } from "@/lib/data/format";
import { diaryLines } from "@/lib/data/warmup-report-format";
import type {
  AnalyticsRun,
  AnalyticsRunOutcome,
  AnalyticsRunWithLog,
  AnalyticsSetting,
  RobotDay,
} from "@/lib/data/robot-reports";
import { cn } from "@/lib/utils";

/**
 * What the robot on the Air tells the dashboard besides warmups (Garreth,
 * 2026-12-14): its latest plan, with the Friday analytics setting, and each
 * phone's Friday analytics run with its log. Until now both were only in the
 * Air's log files.
 */

const OUTCOME: Record<AnalyticsRunOutcome, { label: string; tone: PillTone }> = {
  finished: { label: "Read", tone: "ok" },
  skipped: { label: "Skipped", tone: "warn" },
  crashed: { label: "Crashed", tone: "danger" },
};

function shortVersion(v: string): string {
  return v.replace(/^warmup-runner-/, "");
}

function settingText(s: AnalyticsSetting): string {
  const day = s.day ? s.day[0].toUpperCase() + s.day.slice(1, 3) : "?";
  const when = s.window ? `${s.window[0]}–${s.window[1]}` : s.warmupWindow ? `warmup window ${s.warmupWindow}` : "";
  const zone = s.timezone && s.timezone !== "America/New_York" ? ` ${s.timezone}` : "";
  const who = s.accounts === "all" ? "all accounts" : `${s.accounts} account${s.accounts === 1 ? "" : "s"}`;
  return [`${day} ${when}${zone}`.trim(), who].join(" · ");
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <span className="text-text-muted">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

/** The robot's latest plan. */
export function RobotPlan({ day, phoneNames }: { day: RobotDay; phoneNames: Record<string, string> }) {
  const phone = (id: string) => phoneNames[id] ?? `Phone ${id}`;
  return (
    <div className="flex flex-1 flex-col divide-y divide-border rounded-[20px] border border-border bg-card px-4 py-2 shadow-card sm:px-[18px]">
      <Row label="Version">
        <span className="tnum">{shortVersion(day.robotVersion)}</span>
      </Row>
      <Row label="Plan made">
        <span className="tnum">
          {formatEtDate(day.plannedAt)} {formatEtShort(day.plannedAt)} ET
        </span>
      </Row>
      <Row label="Warmups">
        <span className="tnum">
          {day.warmups} on {day.phones.length} phone{day.phones.length === 1 ? "" : "s"}
        </span>
      </Row>
      <Row label="Friday analytics">
        {day.analyticsSetting ? (
          settingText(day.analyticsSetting)
        ) : (
          <StatusPill tone="danger">Not set</StatusPill>
        )}
      </Row>
      {day.analyticsSlots.length > 0 && (
        <Row label="Today's slots">
          <span className="tnum">
            {day.analyticsSlots
              .map((s) => `${phone(s.deviceId)} ${s.startsAt ? formatEtShort(s.startsAt) : "?"}`)
              .join(" · ")}
          </span>
        </Row>
      )}
    </div>
  );
}

function runLine(run: AnalyticsRun): string {
  const read = run.accounts.reduce((n, a) => n + a.read, 0);
  const problems = run.accounts.reduce((n, a) => n + a.problems, 0);
  const parts = [`${run.accounts.length} account${run.accounts.length === 1 ? "" : "s"}`, `${read} read`];
  if (problems) parts.push(`${problems} problem${problems === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** Each phone's Friday analytics run, newest first; a row opens its log. */
export function AnalyticsRuns({ runs }: { runs: AnalyticsRun[] }) {
  const [open, setOpen] = useState<AnalyticsRun | null>(null);
  return (
    <>
      <div className="flex flex-1 flex-col gap-2">
        {runs.map((run) => {
          const o = OUTCOME[run.outcome];
          return (
            <button
              key={run.id}
              type="button"
              onClick={() => setOpen(run)}
              className="flex min-w-0 items-center gap-3 rounded-[20px] border border-border bg-card px-4 py-3 text-left shadow-card transition-colors hover:border-text-muted/40 hover:bg-card-raised sm:px-[18px]"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-[15px] font-semibold leading-[22px]">
                    {run.deviceName ?? `Phone ${run.deviceId}`}
                  </span>
                  <StatusPill tone={o.tone}>{o.label}</StatusPill>
                </span>
                <span className="truncate text-[13px] text-text-muted">
                  {run.note ?? runLine(run)}
                </span>
              </span>
              <span className="tnum text-xs whitespace-nowrap text-text-muted">
                {formatEtDate(run.endedAt)} · {run.planned} ET
              </span>
            </button>
          );
        })}
      </div>
      {open && <AnalyticsLogSheet key={open.id} run={open} onClose={() => setOpen(null)} />}
    </>
  );
}

type Loaded = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; run: AnalyticsRunWithLog };

/** Plain text of a run, to paste into a chat with Claude. */
function runText(run: AnalyticsRunWithLog): string {
  const head = [
    `Friday analytics run ${run.id}: ${run.deviceName ?? `phone ${run.deviceId}`}, ${run.day} at ${run.planned} New York`,
    `Outcome: ${run.outcome}${run.note ? ` (${run.note})` : ""} · robot ${run.robotVersion}`,
    ...run.accounts.map(
      (a) =>
        `- ${a.handle ?? a.accountId ?? "?"} (${a.platform ?? "?"}): ${a.outcome ?? "?"}` +
        `${a.note ? ` (${a.note})` : ""}, ${a.read}/${a.posts} read, ${a.problems} problems, ` +
        `${a.uploaded}/${a.screenshots} uploaded, viewers ${a.viewers ?? "not tried"}, ended ${a.ended ?? "?"}`,
    ),
  ];
  return `${head.join("\n")}\n\nLog:\n${run.log ?? "(none)"}\n`;
}

function AnalyticsLogSheet({ run, onClose }: { run: AnalyticsRun; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/analytics-runs/${run.id}`, { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as { run?: AnalyticsRunWithLog; error?: string } | null;
        if (!live) return;
        if (!res.ok || !body?.run) setLoaded({ state: "error", message: body?.error ?? `The log could not be read (HTTP ${res.status}).` });
        else setLoaded({ state: "ready", run: body.run });
      } catch {
        if (live) setLoaded({ state: "error", message: "Couldn't reach the server." });
      }
    })();
    return () => {
      live = false;
    };
  }, [run.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const full = loaded.state === "ready" ? loaded.run : null;
  const lines = useMemo(() => (full?.log ? diaryLines(full.log) : []), [full]);
  const o = OUTCOME[run.outcome];

  async function copy() {
    if (!full) return;
    try {
      await navigator.clipboard.writeText(runText(full));
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2500);
  }

  function download() {
    if (!full) return;
    const url = URL.createObjectURL(new Blob([runText(full)], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics-${full.day}-phone-${full.deviceId}-${full.planned.replace(":", "")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Friday analytics log"
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col rounded-t-card border border-border glass-overlay sm:max-h-[85vh] sm:rounded-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border p-5 sm:p-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
              <Robot className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 truncate text-base font-semibold">
                {run.deviceName ?? `Phone ${run.deviceId}`} · Friday analytics
                <StatusPill tone={o.tone}>{o.label}</StatusPill>
              </h2>
              <p className="tnum truncate text-xs text-text-muted">
                {formatEtDate(run.endedAt)} · planned {run.planned} ET
                {run.startedAt ? ` · ${formatEtShort(run.startedAt)} to ${formatEtShort(run.endedAt)} ET` : ""}
                {run.note ? ` · ${run.note}` : ""}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 shrink-0 items-center justify-center text-text-muted hover:text-text-primary"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 sm:p-6">
          {run.accounts.length > 0 && (
            <div className="overflow-x-auto rounded-nested border border-border">
              <table className="w-full text-left text-xs">
                <thead className="text-text-muted">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 font-medium">Account</th>
                    <th className="px-3 py-2 font-medium">Read</th>
                    <th className="px-3 py-2 font-medium">Problems</th>
                    <th className="px-3 py-2 font-medium">Uploaded</th>
                    <th className="px-3 py-2 font-medium">Viewers</th>
                    <th className="px-3 py-2 font-medium">Ended</th>
                  </tr>
                </thead>
                <tbody className="tnum">
                  {run.accounts.map((a, i) => (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="px-3 py-2">
                        {a.handle ?? a.accountId ?? "?"}
                        {a.platform && <span className="text-text-muted"> · {a.platform}</span>}
                        {a.note && <div className="text-pill-red">{a.note}</div>}
                      </td>
                      <td className="px-3 py-2">
                        {a.read}/{a.posts}
                      </td>
                      <td className="px-3 py-2">{a.problems}</td>
                      <td className="px-3 py-2">
                        {a.uploaded}/{a.screenshots}
                      </td>
                      <td className="px-3 py-2">{a.viewers ?? "–"}</td>
                      <td className="px-3 py-2">{a.ended ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {loaded.state === "loading" && (
            <p className="flex items-center gap-2 text-sm text-text-muted">
              <Loader2 className="size-4 animate-spin" /> Reading the log…
            </p>
          )}
          {loaded.state === "error" && (
            <p role="alert" className="rounded-nested bg-danger/10 px-3 py-2 text-sm text-danger">
              {loaded.message}
            </p>
          )}
          {full?.clearedAt && (
            <p className="rounded-nested border border-border px-3 py-2 text-sm text-text-muted">
              This log was cleared on {formatEtDate(full.clearedAt)}: logs are kept for 30 days.
            </p>
          )}
          {full && !full.clearedAt && !full.log && <p className="text-sm text-text-muted">No log was sent with this run.</p>}

          {lines.length > 0 && (
            <div className="overflow-x-auto rounded-nested border border-border bg-card-raised p-3">
              <ol className="font-mono text-xs leading-5">
                {lines.map((l, i) => (
                  <li key={i} className="whitespace-pre">
                    <span className="tnum text-text-muted">{l.time ? `${l.time} ET` : "           "}</span>
                    {"  "}
                    <span className={cn("inline-block w-[7ch]", LEVEL_CLASS[l.level])}>{l.level}</span>
                    {"  "}
                    <span className={l.level === "PROBLEM" ? "text-pill-red" : "text-text-primary"}>{l.msg}</span>
                    {l.extra && <span className="text-text-muted">{`  ${l.extra}`}</span>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          {copied !== "idle" && (
            <span className={cn("mr-auto text-xs", copied === "copied" ? "text-ok" : "text-danger")}>
              {copied === "copied" ? "Copied." : "Couldn't copy. Use Download instead."}
            </span>
          )}
          <button
            onClick={download}
            disabled={!full}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-sm font-medium text-text-muted hover:text-text-primary disabled:opacity-50"
          >
            <Download className="size-4" /> Download
          </button>
          <button
            onClick={() => void copy()}
            disabled={!full}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-2 text-sm font-medium text-text-muted hover:text-text-primary disabled:opacity-50"
          >
            <Copy className="size-4" /> Copy for Claude
          </button>
        </div>
      </div>
    </div>
  );
}
