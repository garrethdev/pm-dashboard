"use client";

import { useEffect, useMemo, useState } from "react";
import { DashCard } from "@/components/ui/card";
import { CtaButton } from "@/components/ui/cta-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { Download, LayoutList } from "@/components/ui/icons";
import { StatusPill } from "@/components/ui/pill";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { SortButton, cycleSort, type SortDir } from "@/components/ui/sort-button";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { type AllPostRow, formatLabel } from "@/lib/data/all-posts-rules";
import { formatEtDate } from "@/lib/data/format";
import { countForYou, type ForYouFilter, matchesForYou } from "@/lib/data/tiktok-for-you-rules";
import { addDays, etDay } from "@/lib/data/work-week-rules";
import { handleLabel } from "@/lib/platform";
import { cn } from "@/lib/utils";

/**
 * Every post from every account in a date range, with its numbers, and the
 * same rows as a CSV (Garreth 2026-12-09, for Yurie). Follows the page's
 * platform switch, like Top posts, and keeps its own From/To dates: the page's
 * 7d/14d/30d pills cannot say "November 3 to 17".
 *
 * TikTok posts also carry TikTok's own For You verdict and AI label
 * (tiktok-for-you-rules.ts, 2026-12-11), with a filter on them that the CSV
 * export follows.
 */

type Key = "views" | "likes" | "comments" | "shares" | "saves";

const COLUMNS: { key: Key; label: string }[] = [
  { key: "views", label: "Views" },
  { key: "likes", label: "Likes" },
  { key: "comments", label: "Comments" },
  { key: "shares", label: "Shares" },
  { key: "saves", label: "Saves" },
];

/** Rows drawn at a time; thousands of table rows at once make the page crawl. */
const PAGE = 100;

const nf = (v: number) => v.toLocaleString("en-US");

/**
 * Of a post's comments, the ones we bought (CS-11, Garreth 2026-12-21), under
 * the count; the rest are real.
 */
function BoughtLine({ n }: { n: number }) {
  return (
    <span className="block text-xs text-text-muted" title="Bought on SocialFlared. The rest are real.">
      {nf(n)} bought
    </span>
  );
}

/** TikTok's verdict on one post; nothing for other platforms or an unread one. */
function ForYouPills({ p }: { p: AllPostRow }) {
  if (!p.forYou && !p.aiLabel) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {p.forYou === "held_back" && <StatusPill tone="danger">Held back</StatusPill>}
      {p.forYou === "recommended" && <StatusPill tone="ok">Recommended</StatusPill>}
      {p.aiLabel && <StatusPill tone="warn">AI label</StatusPill>}
    </span>
  );
}

const DATE_INPUT =
  "rounded-full border border-border bg-card-raised px-3 py-1 text-xs tnum outline-none focus:border-accent";

export function AllPostsCard({ platform }: { platform: "all" | "tiktok" | "instagram" | "facebook" }) {
  const [today] = useState(() => etDay(new Date()));
  const [from, setFrom] = useState(() => addDays(etDay(new Date()), -6));
  const [to, setTo] = useState(today);
  const [posts, setPosts] = useState<AllPostRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<{ key: Key; dir: SortDir } | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [status, setStatus] = useState<ForYouFilter>("all");

  const valid = !!from && !!to && from <= to;
  const query = `from=${from}&to=${to}&platform=${platform}`;
  const csvHref = `/api/analytics/posts?${query}${status === "all" ? "" : `&status=${status}`}&format=csv`;

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    // Clearing to null is the loading state, so the old range's posts never
    // sit under the new dates looking current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosts(null);
    setError(null);
    setShown(PAGE);
    fetch(`/api/analytics/posts?${query}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) setError(d.error);
        setPosts(d.posts ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setError("The posts did not load");
        setPosts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [query, valid]);

  // The filter only exists while some post in range has a TikTok verdict:
  // Instagram and Facebook have nothing to filter on.
  const counts = useMemo(() => countForYou((posts ?? []).filter((p) => p.forYou || p.aiLabel !== null)), [posts]);
  const hasVerdicts = counts.posts > 0;
  const filter: ForYouFilter = hasVerdicts ? status : "all";

  const rows = useMemo(() => {
    const kept = (posts ?? []).filter((p) => matchesForYou(p, filter));
    if (!sort) return kept;
    const sign = sort.dir === "desc" ? -1 : 1;
    // Posts without the number go to the bottom whichever way the column sorts.
    return [...kept].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return sign * (x - y);
    });
  }, [posts, sort, filter]);

  const visible = rows.slice(0, shown);
  const handle = (p: AllPostRow) => handleLabel(p.platform, p.account) ?? p.account;
  const num = (v: number | null) => (v === null ? <span className="text-text-muted">—</span> : nf(v));

  return (
    <DashCard
      title="All posts"
      toolbar={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From"
            value={from}
            max={to || today}
            onChange={(e) => setFrom(e.target.value)}
            className={DATE_INPUT}
          />
          <span className="text-xs text-text-muted">to</span>
          <input
            type="date"
            aria-label="To"
            value={to}
            min={from}
            max={today}
            onChange={(e) => setTo(e.target.value)}
            className={DATE_INPUT}
          />
          {posts && (
            <span className="text-xs whitespace-nowrap text-text-muted tnum">
              {rows.length} {rows.length === 1 ? "post" : "posts"}
            </span>
          )}
        </div>
      }
      headerAction={
        <CtaButton
          href={valid && rows.length ? (hasVerdicts ? csvHref : `/api/analytics/posts?${query}&format=csv`) : undefined}
          disabled={!valid || !rows.length}
          className="max-sm:px-3! max-sm:py-1.5! max-sm:text-xs!"
        >
          <Download className="size-3.5 max-sm:size-3" />
          Export CSV
        </CtaButton>
      }
    >
      {!valid ? (
        <EmptyState icon={LayoutList}>From is after To</EmptyState>
      ) : posts === null ? (
        <TableSkeleton rows={8} />
      ) : posts.length === 0 ? (
        <EmptyState icon={LayoutList}>{error ?? "No posts in this range"}</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {hasVerdicts && (
            <FilterPills
              value={filter}
              // No pill is lit on "all" (every platform); clicking the lit
              // pill again goes back to it.
              onChange={(v) => {
                setStatus((cur) => (cur === v ? "all" : v));
                setShown(PAGE);
              }}
              options={[
                // TikTok only, so the three after it add up to this one
                // ("All 85" next to TikTok-only counts read as 69 posts
                // missing a verdict; Czedrick, 2026-12-11).
                { value: "tiktok", label: `TikTok ${nf(counts.posts)}` },
                { value: "recommended", label: `Recommended ${nf(counts.recommended)}` },
                { value: "held_back", label: `Held back ${nf(counts.heldBack)}` },
                { value: "ai_label", label: `AI label ${nf(counts.aiLabel)}` },
              ]}
            />
          )}
          {rows.length === 0 && <EmptyState icon={LayoutList}>No posts</EmptyState>}
          {/* Phone: one block per post, numbers wrapping under the caption. */}
          <ul className="flex flex-col sm:hidden">
            {visible.map((p) => (
              <li
                key={`${p.platform}:${p.postId}`}
                className="flex flex-col gap-1.5 border-t border-border py-3 first:border-t-0 first:pt-0"
              >
                <div className="flex items-center gap-1.5 text-xs text-text-muted">
                  <PlatformIcon platform={p.platform} />
                  <span className="min-w-0 truncate">{handle(p)}</span>
                  <span className="ml-auto shrink-0 tnum">{formatEtDate(p.postedAt)}</span>
                </div>
                {p.postUrl ? (
                  <a href={p.postUrl} target="_blank" rel="noreferrer" className="line-clamp-2 text-sm">
                    {p.caption?.trim() || "No caption"}
                  </a>
                ) : (
                  <p className="line-clamp-2 text-sm">{p.caption?.trim() || "No caption"}</p>
                )}
                {p.contentType && <p className="text-xs text-text-muted">{p.contentType}</p>}
                <ForYouPills p={p} />
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-muted">
                  {COLUMNS.filter((c) => p[c.key] !== null).map((c) => (
                    <span key={c.key} className="tnum">
                      {nf(p[c.key]!)} {c.label.toLowerCase()}
                      {c.key === "comments" && p.boughtComments ? ` (${nf(p.boughtComments)} bought)` : ""}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>

          {/* Wider screens: the table, the numbers sortable. */}
          <div className={cn("hidden overflow-x-auto", rows.length > 0 && "sm:block")}>
            <table className="w-full text-sm [&_td]:pr-2 [&_th]:pr-2 [&_td:last-child]:pr-0 [&_th:last-child]:pr-0">
              <thead>
                <tr className="text-left text-xs text-text-muted">
                  <th className="pb-2 font-medium whitespace-nowrap">Posted</th>
                  <th className="pb-2 font-medium">Account</th>
                  <th className="pb-2 font-medium">Post</th>
                  <th className="pb-2 font-medium whitespace-nowrap">Content type</th>
                  {hasVerdicts && <th className="pb-2 font-medium whitespace-nowrap">For You</th>}
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="pb-2 text-right font-medium">
                      <SortButton
                        label={c.label}
                        active={sort?.key === c.key}
                        dir={sort?.key === c.key ? sort.dir : "desc"}
                        onClick={() => setSort((cur) => cycleSort(cur, c.key))}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={`${p.platform}:${p.postId}`} className="border-t border-border align-top">
                    <td className="py-2.5 whitespace-nowrap text-text-muted tnum">
                      <span className="block">{formatEtDate(p.postedAt)}</span>
                      <span className="block text-xs">{formatLabel(p.platform, p.format)}</span>
                    </td>
                    <td className="py-2.5 whitespace-nowrap">
                      <span className="flex items-center gap-1.5">
                        <PlatformIcon platform={p.platform} />
                        {handle(p)}
                      </span>
                    </td>
                    <td className="max-w-72 min-w-40 py-2.5">
                      {p.postUrl ? (
                        <a href={p.postUrl} target="_blank" rel="noreferrer" className="line-clamp-2 hover:text-accent">
                          {p.caption?.trim() || "No caption"}
                        </a>
                      ) : (
                        <span className="line-clamp-2">{p.caption?.trim() || "No caption"}</span>
                      )}
                    </td>
                    <td className={cn("py-2.5 text-xs", !p.contentType && "text-text-muted")}>
                      {p.contentType ?? "—"}
                    </td>
                    {hasVerdicts && (
                      <td className="py-2.5">
                        {p.forYou || p.aiLabel ? <ForYouPills p={p} /> : <span className="text-text-muted">—</span>}
                      </td>
                    )}
                    {COLUMNS.map((c) => (
                      <td key={c.key} className="py-2.5 text-right whitespace-nowrap tnum">
                        {num(p[c.key])}
                        {c.key === "comments" && p.boughtComments ? <BoughtLine n={p.boughtComments} /> : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {rows.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="self-center rounded-full px-3 py-1 text-xs font-medium text-text-muted transition-colors hover:text-text-primary tnum"
            >
              Show {Math.min(PAGE, rows.length - shown)} more of {rows.length - shown}
            </button>
          )}
        </div>
      )}
    </DashCard>
  );
}
