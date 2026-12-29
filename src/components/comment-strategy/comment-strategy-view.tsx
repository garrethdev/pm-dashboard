"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChatCircleDots, ExternalLink, Hourglass, Loader2, RotateCw } from "@/components/ui/icons";
import { DashCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { StatusPill } from "@/components/ui/pill";
import { etDateTime, formatEtShort } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import {
  COMMENTS_PER_POST_MAX,
  COMMENTS_PER_POST_MIN,
  type CommentStrategySettings, type FirstHourCheck, type PickedResult, type ReplyPost, type ScoreRow, type TopComment, type TypeComparison } from "@/lib/data/comment-strategy";
import { OUTLINE_BUTTON, compact, contentTypeLabel } from "@/components/comments/shared";

import { ByContentType, Scorecard, TopComments } from "@/components/comment-strategy/comment-results";
import { CommentVideos } from "@/components/comment-strategy/comment-videos";
import { CommentWeekCard } from "@/components/comment-strategy/comment-week-card";
import type { CommentWeek } from "@/lib/data/comment-week";
import type { CommentVideo } from "@/lib/data/comment-videos";

type Results = { rows: PickedResult[] } | { error: string };

/**
 * Comment Strategy page. Group 1 (CS-02/03/04): each Instagram post's first
 * hour against that account's usual, and the picks. Yurie can add or take off
 * a pick, or add a post that is already winning; the database holds the week
 * to its limit. Groups 2 to 4
 * (CS-01, CS-06): the picked posts, their bought comments and their results,
 * and the switch that stops buying.
 */
export function CommentStrategyView({
  settings,
  checks,
  results,
  replies,
  top,
  comparison,
  videos,
  week,
  score,
}: {
  settings: CommentStrategySettings;
  checks: FirstHourCheck[];
  results: Results;
  replies: ReplyPost[] | { error: string };
  top: TopComment[] | { error: string };
  comparison: TypeComparison[] | { error: string };
  videos: CommentVideo[] | { error: string };
  week: CommentWeek | { error: string };
  score: ScoreRow[] | { error: string };
}) {

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Strategy</h1>
          {!settings.startedAt && <StatusPill tone="gray">Off</StatusPill>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {settings.startedAt && <CommentsPerPost value={settings.commentsPerPost} />}
          {settings.startedAt && <BuyingSwitch on={settings.buyingOn} />}
          <Link href="/comment-generator" className={OUTLINE_BUTTON}>
            <ChatCircleDots className="size-4" /> Comment Generator
          </Link>
        </div>
      </div>

      <CommentWeekCard week={week} target={{ posts: settings.maxPicksPerWeek, budget: settings.weeklyBudget }} commentsPerPost={settings.commentsPerPost} />

      <CommentVideos videos={videos} buyingOn={settings.buyingOn} />

      <DashCard title="First-hour checks">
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

      <PickedPosts results={results} />
      <Scorecard rows={score} />
      <ReplyPosts replies={replies} />
      <TopComments top={top} />
      <ByContentType comparison={comparison} />
    </div>
  );
}

/**
 * The videos answering planted comments (CS-10), the soonest due first. Each
 * is made in its post's lane, due 4 days after the comment went live. The
 * story number is what a hand-made batch (Story Wall) is made from.
 */
function ReplyPosts({ replies }: { replies: ReplyPost[] | { error: string } }) {
  if ("error" in replies) {
    return (
      <DashCard title="Comment replies">
        <p className="text-sm text-text-muted">{replies.error}</p>
      </DashCard>
    );
  }
  return (
    <DashCard title="Comment replies">
      {replies.length === 0 ? (
        <EmptyState icon={Hourglass}>No planted comments to answer yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="w-36 pb-2 font-medium">Due</th>
                <th className="w-44 pb-2 font-medium">Account</th>
                <th className="w-36 pb-2 font-medium">Lane</th>
                <th className="pb-2 font-medium">Comment</th>
                <th className="w-20 pb-2 text-right font-medium">Story</th>
                <th className="w-32 pb-2 font-medium">Reply video</th>
              </tr>
            </thead>
            <tbody>
              {replies.map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="py-3 whitespace-nowrap text-text-muted tnum">{etDateTime(r.dueBy)}</td>
                  <td className="py-3">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <PlatformIcon platform="instagram" className="size-3.5 shrink-0" />
                      <span className="truncate">{r.account ?? "—"}</span>
                      {r.postUrl && (
                        <a href={r.postUrl} target="_blank" rel="noreferrer" className="shrink-0 text-text-muted hover:text-text-primary" aria-label="Open the post">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                    </span>
                  </td>
                  <td className="truncate py-3 text-text-muted">{contentTypeLabel(r.lane)}</td>
                  <td className="py-3">
                    <span className="line-clamp-2 break-words">{r.comment}</span>
                  </td>
                  <td className="py-3 text-right text-text-muted tnum">{r.storyId}</td>
                  <td className="py-3">
                    <span className="flex flex-col gap-1">
                      {r.status === "posted" ? (
                        <StatusPill tone="ok" className="self-start">Posted</StatusPill>
                      ) : r.status === "skipped" ? (
                        <StatusPill tone="gray" className="self-start">Not posted</StatusPill>
                      ) : r.status === "made" ? (
                        <StatusPill tone="info" className="self-start">On the To-do</StatusPill>
                      ) : (
                        <StatusPill tone="gray" className="self-start">To make</StatusPill>
                      )}
                      {r.late && <StatusPill tone="warn" className="self-start">Late</StatusPill>}
                      {r.contentId && <span className="text-xs text-text-muted">{r.contentId}</span>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashCard>
  );
}

/** Auto-buy (worded so 2026-12-29; it was Stop / Start buying). Off: no new sets and no new orders; bought ones are still checked. */
function BuyingSwitch({ on }: { on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function flip() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comment-strategy/buying", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on: !on }),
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
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-danger">{error}</span>}
      <button type="button" role="switch" aria-checked={on} aria-label="Auto-buy" disabled={busy} onClick={() => void flip()} className={OUTLINE_BUTTON}>
        Auto-buy
        <span className={cn("relative h-4 w-7 shrink-0 rounded-full transition-colors", on ? "bg-accent" : "bg-text-muted/40")}>
          <span className={cn("absolute top-0.5 size-3 rounded-full bg-white transition-all", on ? "left-3.5" : "left-0.5")} />
        </span>
        {/* As wide as "Off", so the button does not change size. */}
        <span className={cn("w-5 text-left", !on && "text-text-muted")}>{busy ? <Loader2 className="size-3.5 animate-spin" /> : on ? "On" : "Off"}</span>
      </button>
    </span>
  );
}

/** How many comments each picked post gets, the planted story included (Garreth, 2026-12-21). */
function CommentsPerPost({ value }: { value: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(n: number) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comment-strategy/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentsPerPost: n }),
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

  const options = Array.from({ length: COMMENTS_PER_POST_MAX - COMMENTS_PER_POST_MIN + 1 }, (_, i) => COMMENTS_PER_POST_MIN + i);
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-danger">{error}</span>}
      <label className="flex items-center gap-2 text-xs text-text-muted">
        Comments per post
        <select
          value={value}
          disabled={busy}
          onChange={(e) => void save(Number(e.target.value))}
          className="rounded-nested border border-border bg-bg/60 px-2 py-1.5 text-sm text-text-primary tnum"
        >
          {options.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </span>
  );
}

const money = (n: number) => `$${n.toFixed(2)}`;
const num = (n: number | null) => (n === null ? "—" : compact(n));

function PickedPosts({ results }: { results: Results }) {
  if ("error" in results) {
    return (
      <DashCard title="Picked posts">
        <p className="text-sm text-text-muted">{results.error}</p>
      </DashCard>
    );
  }
  return (
    <DashCard title="Picked posts">
      {results.rows.length === 0 ? (
        <EmptyState icon={Hourglass}>No posts picked in the last 14 days.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="w-36 pb-2 font-medium">Posted</th>
                <th className="pb-2 font-medium">Account</th>
                <th className="w-[26%] pb-2 font-medium">Bought comments</th>
                <th className="w-24 pb-2 text-right font-medium">Real comments</th>
                <th className="w-24 pb-2 text-right font-medium">First hour</th>
                <th className="w-24 pb-2 text-right font-medium">A day later</th>
                <th className="w-24 pb-2 text-right font-medium">A week later</th>
                <th className="w-24 pb-2 font-medium">Her reply</th>
              </tr>
            </thead>
            <tbody>
              {results.rows.map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="py-3 whitespace-nowrap text-text-muted tnum">{etDateTime(r.postedAt)}</td>
                  <td className="py-3">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <PlatformIcon platform="instagram" className="size-3.5 shrink-0" />
                      <span className="truncate">{r.account}</span>
                      {r.permalink && (
                        <a href={r.permalink} target="_blank" rel="noreferrer" className="shrink-0 text-text-muted hover:text-text-primary" aria-label="Open the post">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      {r.winner && <StatusPill tone="info">Winner</StatusPill>}
                    </span>
                  </td>
                  <td className="py-3">
                    <SetState result={r} />
                  </td>
                  <td className="py-3 text-right tnum">{num(r.set?.commentsReal ?? null)}</td>
                  <td className="py-3 text-right tnum">{num(r.views)}</td>
                  <td className="py-3 text-right tnum">
                    {num(r.day1Views)}
                    {r.day1Comments !== null && <span className="block text-xs text-text-muted">{r.day1Comments} comments</span>}
                  </td>
                  <td className="py-3 text-right tnum">
                    {num(r.week1Views)}
                    {r.week1Comments !== null && <span className="block text-xs text-text-muted">{r.week1Comments} comments</span>}
                  </td>
                  <td className="py-3">
                    {r.set?.reply === "done" ? (
                      <StatusPill tone="ok">Done</StatusPill>
                    ) : r.set?.reply === "skipped" ? (
                      <StatusPill tone="gray">Skipped</StatusPill>
                    ) : r.set?.reply === "todo" ? (
                      <StatusPill tone="info">On the To-do</StatusPill>
                    ) : (
                      <span className="text-text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashCard>
  );
}

/** Sends a set the writer gave up on back to it. */
function TryAgain({ setId }: { setId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comments/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setIds: [setId] }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not sent");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" disabled={busy} onClick={() => void retry()} className={`${OUTLINE_BUTTON} self-start`}>
        <RotateCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} /> Try again
      </button>
      {error && <span className="text-xs text-danger">{error}</span>}
    </>
  );
}

/** Where a picked post's comments are: not bought (test week), being written, bought, landed. */
function SetState({ result: r }: { result: PickedResult }) {
  const s = r.set;
  if (!s) {
    return r.phase === "buying" || r.winner ? <StatusPill tone="gray">Not bought</StatusPill> : <StatusPill tone="gray">Test week</StatusPill>;
  }
  const line = (text: string | null) => (text ? <span className="text-xs text-text-muted">{text}</span> : null);
  if (s.status === "writing") return <StatusPill tone="info">Being written</StatusPill>;
  if (s.expired && s.status !== "skipped" && s.status !== "writing") {
    return <StatusPill tone="gray">{s.status === "failed" ? "Not written in time" : s.status === "drafted" ? "Not approved in time" : "Not bought in time"}</StatusPill>;
  }
  if (s.status === "failed") {
    return (
      <span className="flex flex-col gap-1">
        <StatusPill tone="warn" className="self-start">Writing failed</StatusPill>
        {line(s.writerError)}
        <TryAgain setId={s.id} />
      </span>
    );
  }
  if (s.ordering) {
    return (
      <span className="flex flex-col gap-1">
        <StatusPill tone="warn" className="self-start">Being bought</StatusPill>
        {line(s.note)}
      </span>
    );
  }
  if (s.status === "drafted") return <StatusPill tone="info">Waiting for approval</StatusPill>;
  if (s.status === "skipped") return <StatusPill tone="gray">Not bought: turned down</StatusPill>;
  if (s.status === "approved") {
    return (
      <span className="flex flex-col gap-1">
        <StatusPill tone="gray" className="self-start">Approved, not bought yet</StatusPill>
        {line(s.note)}
      </span>
    );
  }
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <StatusPill tone={s.landed > 0 ? "ok" : "info"}>{s.landed > 0 ? `${s.landed} of ${s.ordered} landed` : "Bought"}</StatusPill>
        {s.cost !== null && <span className="text-xs text-text-muted tnum">{money(s.cost)}</span>}
      </span>
      {line(s.plantedLanded ? "Planted story is up" : s.landed > 0 ? "Planted story not seen yet" : null)}
    </span>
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
