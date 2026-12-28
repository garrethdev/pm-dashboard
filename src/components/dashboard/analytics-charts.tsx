"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Cards,
  ChartBar,
  Check,
  ExternalLink,
  Users,
} from "@/components/ui/icons";
import type { Fleet } from "@/lib/fleet";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Avatar } from "@/components/ui/avatar";
import { Card, DashCard } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { FilterPills } from "@/components/ui/filter-pills";
import { TopPostsCard } from "@/components/dashboard/top-posts-card";
import { AllPostsCard } from "@/components/dashboard/all-posts-card";
import { FleetDeepSide } from "@/components/dashboard/fleet-deep-side";
import type { FleetDeep } from "@/lib/data/fleet-deep";
import { AnalyticsSkeleton } from "@/components/dashboard/analytics-skeleton";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { platformProfileUrl, toPlatform } from "@/lib/platform";
import { formatEtDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import { useDataRefresh } from "@/lib/refresh-bus";
import {
  RANGES,
  type ContentTypeRow,
  type AccountPerfRow,
  type AnalyticsData,
  type PlatformKey,
  type RangeKey,
  type SeriesPoint,
} from "@/lib/data/analytics";

const nf = (v: number) => v.toLocaleString("en-US");
const compact = (v: number) =>
  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v / 1000).toFixed(1)}k` : String(v);

const AXIS = { stroke: "var(--text-muted)", fontSize: 11, tickLine: false, axisLine: false } as const;

const profileNumber = (p: string | null) => (p ? p.replace(/\D+/g, "") : "");
// Rows here come out of the two performance tables, so they are only ever
// TikTok or Instagram; the shared helpers are used so the links and marks match
// the Accounts table.
const platformUrl = (platform: string, account: string) =>
  platformProfileUrl(toPlatform(platform), account) ?? undefined;

function Tip({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="glass-overlay rounded-nested border border-border px-3 py-2">
      <p className="mb-1.5 text-[11px] text-text-muted">{title}</p>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center gap-5 text-xs whitespace-nowrap">
          <span className="text-text-muted">{k}</span>
          <span className="ml-auto font-medium tnum">{v}</span>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────────── Views trend ──────────────────────────────── */

type Metric = "avg" | "total";

/**
 * The platforms the trend can draw, in drawing order. Facebook (PF-24) has no
 * colour of its own in the palette, and the cyan accent is rationed, so it is
 * drawn in the muted text colour rather than a new token.
 */
const TREND_PLATFORMS = [
  { key: "tiktok", label: "TikTok", color: "var(--accent)", grad: "ttG", views: "tiktokViews", avg: "tiktokAvgViews", posts: "tiktokPosts" },
  { key: "instagram", label: "Instagram", color: "var(--info)", grad: "igG", views: "instagramViews", avg: "instagramAvgViews", posts: "instagramPosts" },
  { key: "facebook", label: "Facebook", color: "var(--text-muted)", grad: "fbG", views: "facebookViews", avg: "facebookAvgViews", posts: "facebookPosts" },
] as const;

/**
 * Which lines a selection draws. On All, TikTok and Instagram always show (as
 * they always have), Facebook only when it posted in the range: Cloud has no
 * Facebook accounts, and a flat Facebook line there would read as dead.
 */
function trendPlatforms(platform: PlatformKey, data: SeriesPoint[]) {
  if (platform !== "all") return TREND_PLATFORMS.filter((p) => p.key === platform);
  const fbPosted = data.some((d) => d.facebookPosts > 0);
  return TREND_PLATFORMS.filter((p) => p.key !== "facebook" || fbPosted);
}

function ViewsTrend({
  data,
  platform,
  metric,
}: {
  data: SeriesPoint[];
  platform: PlatformKey;
  metric: Metric;
}) {
  const lines = trendPlatforms(platform, data);
  return (
    // -mb-5 only: the plot keeps its own left/right gutter so the axis labels
    // line up under the card title instead of running into the card edge.
    <div className="-mb-5 h-full min-h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <defs>
            {TREND_PLATFORMS.map((p) => (
              <linearGradient key={p.grad} id={p.grad} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={p.color} stopOpacity={0.2} />
                <stop offset="100%" stopColor={p.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="2 4" />
          <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={28} padding={{ left: 8, right: 8 }} />
          <YAxis
            {...AXIS}
            width={52}
            // Default ticks are right-aligned against the axis line, which
            // inset them from the card edge. Anchoring at x=0 lines the labels
            // up with the card title.
            tick={(props) => {
              const { y, payload } = props as { y: number; payload: { value: number } };
              return (
                <text x={0} y={y} dy={4} textAnchor="start" fill="var(--text-muted)" fontSize={11}>
                  {compact(payload.value)}
                </text>
              );
            }}
          />
          <Tooltip
            cursor={{ stroke: "var(--chart-cursor)", strokeDasharray: "2 4" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as SeriesPoint;
              const rows: [string, string][] = [
                ["Views", nf(d.views)],
                ["Posts", nf(d.posts)],
                ["Avg views", nf(d.avgViews)],
              ];
              if (platform === "all") {
                for (const p of lines) {
                  const avg = d[p.avg];
                  const posts = d[p.posts];
                  rows.push([
                    p.label,
                    metric === "avg"
                      ? `${avg == null ? "no posts" : nf(avg)}${posts ? ` (${posts}p)` : ""}`
                      : nf(d[p.views]),
                  ]);
                }
              }
              return <Tip title={String(label)} rows={rows} />;
            }}
          />
          {/* Averages are not stacked: stacking two averages would draw a
              number that means nothing. Totals are. */}
          {lines.map((p) => (
            <Area
              key={p.key}
              type="monotone"
              dataKey={metric === "avg" ? p.avg : p.views}
              connectNulls={metric === "avg" ? false : undefined}
              stackId={metric === "avg" ? undefined : "v"}
              stroke={p.color}
              strokeWidth={2}
              fill={`url(#${p.grad})`}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--bg)" }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Legend + headline total, shown on the Views card header. */
function TrendLegend({
  data,
  platform,
  metric,
}: {
  data: SeriesPoint[];
  platform: PlatformKey;
  metric: Metric;
}) {
  // Weighted (sum views / sum posts), not a mean of the daily means — a 2-post
  // day must not count as much as a 40-post day.
  const avgOf = (views: number, posts: number) => (posts ? Math.round(views / posts) : 0);

  const items: [string, string, string][] = trendPlatforms(platform, data).map((p) => {
    const views = data.reduce((n2, d) => n2 + d[p.views], 0);
    const posts = data.reduce((n2, d) => n2 + d[p.posts], 0);
    return [p.label, p.color, metric === "avg" ? `${nf(avgOf(views, posts))} avg` : compact(views)];
  });
  // Each platform now carries its own figure, so a combined headline only adds
  // something in Total mode, where the sum is meaningful.
  const total = data.reduce((sum, d) => sum + d.views, 0);
  const headline = metric === "avg" ? "" : `${compact(total)} views`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {headline && <span className="text-xs tnum text-text-muted">{headline}</span>}
      {items.map(([label, color, value]) => (
        <span key={label} className="inline-flex items-center gap-1.5 text-xs text-text-muted">
          <span className="size-2 rounded-full" style={{ background: color }} />
          {label}
          <span className="font-semibold tnum text-text-primary">{value}</span>
        </span>
      ))}
    </div>
  );
}

/* ──────────────────────────────── Headline tiles ──────────────────────────── */

/** A metric tile with its % change and a sparkline over the selected range. */
function MetricTile({
  label,
  value,
  spark,
  delta,
  id,
}: {
  label: string;
  value: string;
  spark: number[];
  delta: number | null;
  id: string;
}) {
  const data = spark.map((v, i) => ({ i, v }));
  // A single bucket has no shape to plot, so the sparkline is dropped rather
  // than drawn as a misleading flat line.
  const plottable = data.length > 1;
  const up = (delta ?? 0) > 0;
  const flat = delta === null || delta === 0;
  // Every metric here reads better when it rises, so up is green throughout.
  const tone = flat ? "var(--text-muted)" : up ? "var(--ok)" : "var(--danger)";
  const Icon = up ? ArrowUpRight : ArrowDownRight;

  return (
    <div className="dot-fade flex flex-col justify-between gap-2 overflow-hidden rounded-nested border border-border bg-card-raised px-4 py-3 text-text-muted">
      <span className="relative z-10 text-xs text-text-muted">{label}</span>
      <div className="relative z-10 flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="font-display text-2xl leading-none font-semibold tnum text-text-primary">
          {value}
        </span>
        {!flat && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-xs font-medium tnum",
              up ? "text-ok" : "text-danger",
            )}
          >
            <Icon className="size-3" />
            {Math.abs(delta as number)}%
          </span>
        )}
      </div>
      {/* -mx-4 cancels the tile's horizontal padding so the line runs edge to edge. */}
      <div className="relative z-10 -mx-4 h-7">
        {plottable && (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={tone} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={tone} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="v"
                stroke={tone}
                strokeWidth={1.5}
                fill={`url(#sp-${id})`}
                dot={false}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

function BestAccountTile({ data }: { data: AnalyticsData }) {
  const b = data.bestAccount;
  const num = profileNumber(b?.geelarkProfile ?? null);

  const inner = (
    <>
      <Avatar src={b?.avatarUrl} className="size-10" />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1.5">
          {b && <PlatformIcon platform={b.platform} className="size-3 shrink-0 text-text-muted" />}
          <span className="truncate text-sm font-semibold text-text-primary">{b?.label}</span>
        </span>
        <span className="text-xs tnum text-text-muted">
          {b ? `${nf(b.views)} views, ${nf(b.posts)} posts` : ""}
        </span>
      </span>
    </>
  );

  return (
    <div className="dot-fade flex flex-col gap-2.5 rounded-nested border border-border bg-card-raised px-4 py-3 text-text-muted">
      <span className="relative z-10 text-xs text-text-muted">Best performing account</span>
      {!b ? (
        <span className="relative z-10 text-sm text-text-muted">No posts in range</span>
      ) : num ? (
        <Link
          href={`/accounts/${num}` as never}
          className="relative z-10 flex items-center gap-3 hover:opacity-80"
        >
          {inner}
        </Link>
      ) : (
        <span className="relative z-10 flex items-center gap-3">{inner}</span>
      )}
    </div>
  );
}

/* ────────────────────── Avg views by character + types ────────────────────── */

function CharacterBars({ data }: { data: AnalyticsData }) {
  if (data.characters.length === 0) {
    return (
      <EmptyState icon={ChartBar} compact className="h-full">
        No posts yet
      </EmptyState>
    );
  }
  return (
    // h-full so the chart grows to match the taller card beside it instead of
    // leaving dead space under a fixed height.
    <div className="no-scrollbar h-full min-h-[200px] w-full overflow-x-auto">
      <div className="h-full min-w-[20rem]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data.characters}
          margin={{ top: 8, right: 4, bottom: 0, left: -14 }}
          barCategoryGap="18%"
        >
          <XAxis dataKey="character" {...AXIS} />
          <YAxis {...AXIS} width={40} />
          <Tooltip
            cursor={{ fill: "var(--card-raised)" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as AnalyticsData["characters"][number];
              return (
                <Tip
                  title={d.character}
                  rows={[
                    ["Avg views", nf(d.avgViews)],
                    ["Posts", nf(d.posts)],
                    ["Accounts", nf(d.accounts)],
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="avgViews" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.characters.map((c) => (
              <Cell key={c.character} fill="var(--accent)" />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      </div>
    </div>
  );
}

const TH = "pb-6 pr-6 font-medium whitespace-nowrap last:pr-0";
const TD = "py-2.5 pr-6 whitespace-nowrap last:pr-0";

function ContentTypes({ data, only }: { data: AnalyticsData; only: string }) {
  if (data.contentTypes.length === 0) {
    return (
      <EmptyState icon={Cards} compact className="h-full">
        No posts attributed to a content type
      </EmptyState>
    );
  }

  const shown = only === "all" ? data.contentTypes : data.contentTypes.filter((t) => t.character === only);
  // Selected a character the rollup has nothing for. Say which, and say why it
  // is empty rather than showing a bare table — "no posts measured" is a real
  // state here, not a glitch: the character may not have posted yet, or its
  // accounts may not be feeding the analytics ingest.
  if (shown.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        No posts measured for {only} in this range.
      </p>
    );
  }
  // One scale across everything on screen, so bar lengths stay comparable
  // between characters rather than each group normalising to its own best row.
  const max = Math.max(...shown.map((t) => t.medianViews), 1);

  /** Best / worst within a character; the middle stays neutral. */
  const rankTone = (row: ContentTypeRow) => {
    const peers = data.contentTypes.filter((t) => t.character === row.character);
    if (peers.length < 2) return { bar: "var(--accent)", text: "text-text-primary" };
    const sorted = [...peers].sort((a, b) => b.medianViews - a.medianViews);
    if (sorted[0].contentType === row.contentType) return { bar: "var(--ok)", text: "text-ok" };
    if (sorted[sorted.length - 1].contentType === row.contentType)
      return { bar: "var(--danger)", text: "text-danger" };
    return { bar: "var(--accent)", text: "text-text-primary" };
  };

  return (
    <div className="h-[300px] overflow-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-text-muted">
              <th className={cn(TH, "sticky top-0 z-10 bg-card")}>Content type</th>
              <th className={cn(TH, "sticky top-0 z-10 bg-card")}>Median views</th>
              <th className={cn(TH, "sticky top-0 z-10 bg-card text-right")}>Best</th>
              <th className={cn(TH, "sticky top-0 z-10 bg-card text-right")}>Posts</th>
              <th className={cn(TH, "sticky top-0 z-10 bg-card text-right")}>Total views</th>
              <th className={cn(TH, "sticky top-0 z-10 bg-card text-right")}>Eng. rate</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t, i) => {
              const firstOfGroup = i === 0 || shown[i - 1].character !== t.character;
              const tone = rankTone(t);
              return [
                // A labelled divider row separates one character from the next.
                firstOfGroup && only === "all" ? (
                  <tr key={`${t.character}-head`}>
                    <td colSpan={6} className={cn("pb-1.5 text-xs font-medium text-text-muted", i > 0 && "border-t border-border pt-4")}>
                      {t.character}
                    </td>
                  </tr>
                ) : null,
                <tr key={`${t.character}-${t.contentType}`}>
                  <td className={cn(TD, "max-w-[168px] truncate")} title={t.displayName}>
                    {t.displayName}
                  </td>
                  <td className={cn(TD, "w-[38%] min-w-[140px]")}>
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-card-raised">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${Math.max((t.medianViews / max) * 100, 2)}%`,
                            background: tone.bar,
                          }}
                        />
                      </span>
                      <span className={cn("w-10 text-right text-xs font-semibold tnum", tone.text)}>
                        {nf(t.medianViews)}
                      </span>
                    </span>
                  </td>
                  <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(t.bestViews)}</td>
                  <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(t.posts)}</td>
                  <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(t.views)}</td>
                  <td className={cn(TD, "text-right tnum text-text-muted")}>
                    {t.engRate == null ? "—" : `${t.engRate}%`}
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
    </div>
  );
}

/* ───────────────────────────── Account performance ────────────────────────── */

type SortKey = keyof Pick<
  AccountPerfRow,
  | "account"
  | "posts"
  | "views"
  | "medianViews"
  | "avgViews"
  | "suppressedPct"
  | "likes"
  | "comments"
  | "shares"
  | "saves"
  | "engRate"
  | "engagement"
>;
type Sort = { key: SortKey; dir: "asc" | "desc" };

/** Same three-state cycle the Accounts table uses: desc → asc → off. */
function cycleSort(cur: Sort | null, key: SortKey): Sort | null {
  if (cur?.key !== key) return { key, dir: "desc" };
  if (cur.dir === "desc") return { key, dir: "asc" };
  return null;
}

function AccountPerformance({ rows }: { rows: AccountPerfRow[] }) {
  const router = useRouter();
  // Median, not total: a per-post throttle inflates totals and averages while
  // leaving the median where it belongs (see zara_bloom_1, 2026-09-02).
  const [sort, setSort] = useState<Sort | null>({ key: "medianViews", dir: "desc" });

  const sorted = [...rows];
  if (sort) {
    sorted.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      let cmp: number;
      if (typeof av === "string" || typeof bv === "string") {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""));
      } else {
        // Nulls (an account with no views has no engagement rate) sort last.
        cmp = (av ?? -Infinity) < (bv ?? -Infinity) ? -1 : (av ?? -Infinity) > (bv ?? -Infinity) ? 1 : 0;
      }
      return sort.dir === "desc" ? -cmp : cmp;
    });
  }

  const head = (label: string, key: SortKey, align?: "right", hint?: string) => {
    const active = sort?.key === key;
    const Icon = active ? (sort!.dir === "desc" ? ArrowDown : ArrowUp) : ArrowUpDown;
    return (
      <th className={cn(TH, "sticky top-0 z-10 bg-card", align === "right" && "text-right")}>
        <button
          type="button"
          title={hint}
          onClick={() => setSort((s) => cycleSort(s, key))}
          className={cn(
            "inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-text-primary",
            active && "text-accent",
            hint && "cursor-help decoration-dotted underline-offset-4 hover:underline",
          )}
        >
          {label}
          <Icon className={cn("size-3", !active && "opacity-50")} />
        </button>
      </th>
    );
  };

  if (rows.length === 0) {
    return (
      <EmptyState icon={Users} compact>
        No accounts yet
      </EmptyState>
    );
  }

  return (
    <div className="max-h-[520px] overflow-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-text-muted">
            {head("Account", "account")}
            {head("Posts", "posts", "right")}
            {head("Median", "medianViews", "right")}
            {head("Avg", "avgViews", "right")}
            {head("Views", "views", "right")}
            {head(
              "Supp.",
              "suppressedPct",
              "right",
              "Posts that almost nobody saw (10 views or fewer) in the selected range. A high % means the platform is barely showing this account.",
            )}
            {head("Likes", "likes", "right")}
            {head("Comments", "comments", "right")}
            {head("Shares", "shares", "right")}
            {head("Saves", "saves", "right")}
            {head("Eng. rate", "engRate", "right")}
            {head("Total eng.", "engagement", "right")}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const num = profileNumber(r.geelarkProfile);
            return (
              <tr
                key={r.account}
                onClick={(e) => {
                  // Row opens the account page, but not when the click was meant
                  // for the username link or a text selection.
                  if ((e.target as HTMLElement).closest("a,button")) return;
                  if (window.getSelection()?.toString()) return;
                  if (num) router.push(`/accounts/${num}` as never);
                }}
                className={cn(
                  "border-t border-border",
                  num && "cursor-pointer hover:bg-card-raised/50",
                )}
              >
                <td className={TD}>
                  <a
                    href={platformUrl(r.platform, r.account)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 font-medium text-accent hover:opacity-80"
                  >
                    <PlatformIcon platform={r.platform} className="size-3 shrink-0" />
                    {r.label}
                    <ExternalLink className="size-3 opacity-70" />
                  </a>
                  {/* Retired accounts keep their posts in the totals — those
                      views really happened — but must not read as live. */}
                  {!r.isActive && (
                    <span className="ml-2 rounded-full bg-card-raised px-2 py-0.5 text-[11px] text-text-muted">
                      retired
                    </span>
                  )}
                </td>
                <td className={cn(TD, "text-right tnum")}>{nf(r.posts)}</td>
                <td className={cn(TD, "text-right font-semibold tnum")}>{nf(r.medianViews)}</td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.avgViews)}</td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.views)}</td>
                {/* >=40% of posts under 10 views is the collapsing threshold. */}
                <td
                  className={cn(
                    TD,
                    "text-right tnum",
                    r.suppressedPct >= 40
                      ? "text-danger"
                      : r.suppressedPct >= 25
                        ? "text-orange"
                        : "text-text-muted",
                  )}
                >
                  {r.suppressedPct}%
                </td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.likes)}</td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.comments)}</td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.shares)}</td>
                <td className={cn(TD, "text-right tnum text-text-muted")}>{nf(r.saves)}</td>
                <td className={cn(TD, "text-right tnum")}>{r.engRate == null ? "—" : `${r.engRate}%`}</td>
                <td className={cn(TD, "text-right font-semibold tnum")}>{nf(r.engagement)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ──────────────────────────────── Page shell ──────────────────────────────── */

/** The slice the server rendered into `initial`. */
const SERVER_KEY = "7d|all";

export function AnalyticsView({ initial, fleet, demoDeep = null }: { initial: AnalyticsData; fleet?: Fleet; /** `?deep=demo`: made-up numbers for the Deep side. */ demoDeep?: FleetDeep | null }) {
  const [picked, setPlatform] = useState<PlatformKey>("all");
  // DA-10: the same Overview / Deep switch as the account page, at the right
  // end of the first row, after the range pills.
  const [mode, setMode] = useState<"overview" | "deep">("overview");
  // Facebook is a tab in Physical only, where Facebook accounts live; its
  // numbers come from the daily Facebook robot (PF-24, 2026-10-07). Switching
  // to Cloud with it picked falls back to All rather than an empty page.
  const platform: PlatformKey = picked === "facebook" && fleet !== "physical" ? "all" : picked;
  const [range, setRange] = useState<RangeKey>("7d");
  const [ctChar, setCtChar] = useState<string>("all");
  const [metric, setMetric] = useState<Metric>("avg");
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);

  /**
   * Which slice `data` actually holds — not which slice the pills are showing.
   *
   * These came apart in two ways, and both put real numbers under a wrong
   * label. The first was a "skip the redundant first fetch" test written as
   * `range === "7d" && platform === "all"`, which is true on the initial mount
   * AND every later time you navigate back to those pills. 7d/all -> 30d/tiktok
   * -> 7d/all therefore skipped the refetch and left the TikTok 30-day numbers
   * sitting under a 7-day All header.
   *
   * The second was request ordering: two switches in quick succession are two
   * in-flight fetches, and whichever ANSWERS last won, not whichever was asked
   * last. A slow 90d response landing after a fast 7d one overwrote it.
   *
   * `requestedKey` is the fix for both. It records the slice we last asked for,
   * so a response that no longer matches is dropped on arrival, and the effect
   * fires on any real change of selection instead of guessing from the values.
   */
  const requestedKey = useRef(SERVER_KEY);
  const [loadedKey, setLoadedKey] = useState(SERVER_KEY);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const load = useCallback(async (r: RangeKey, p: PlatformKey, key: string) => {
    setLoading(true);
    setFailedKey(null);
    try {
      const res = await fetch(`/api/analytics?range=${r}&platform=${p}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`analytics HTTP ${res.status}`);
      const body = await res.json();
      if (requestedKey.current !== key) return; // superseded by a newer pick
      if (!body.data) throw new Error("analytics response carried no data");
      setData(body.data as AnalyticsData);
      setLoadedKey(key);
    } catch (err) {
      if (requestedKey.current !== key) return;
      // The old numbers stay on screen — blanking the page helps nobody — but
      // the banner below says whose numbers they are, so the header is never
      // read as a description of what is displayed.
      console.error("analytics range load failed", err);
      setFailedKey(key);
    } finally {
      if (requestedKey.current === key) setLoading(false);
    }
  }, []);

  const wantedKey = `${range}|${platform}`;
  useEffect(() => {
    // Guarded on the REQUESTED key, not the loaded one: a failed load must not
    // re-arm this effect and spin.
    if (wantedKey === requestedKey.current) return;
    requestedKey.current = wantedKey;
    load(range, platform, wantedKey);
  }, [wantedKey, range, platform, load]);

  // Refresh re-reads the range and platform on screen. `requestedKey` is left
  // alone deliberately: this is the same slice being asked for again, not a new
  // pick, so the in-flight guard above should accept the answer rather than
  // treat it as superseded.
  useDataRefresh(
    useCallback(() => load(range, platform, wantedKey), [load, range, platform, wantedKey]),
  );

  const showingOtherSlice = !loading && loadedKey !== wantedKey;
  const loadedLabel = (() => {
    const [r, p] = loadedKey.split("|");
    const rl = RANGES.find((x) => x.key === r)?.label ?? r;
    const pl =
      p === "all" ? "All platforms" : p === "tiktok" ? "TikTok" : p === "facebook" ? "Facebook" : "Instagram";
    return `${rl} · ${pl}`;
  })();

  const s = data.summary;
  const series = data.series;
  // Every live character, not only the ones with measured posts. A character
  // that has not posted yet — or whose platform is not feeding analytics —
  // should still be selectable, and then say so. Anything the rollup knows
  // about but accounts does not (an "unassigned" bucket, a retired character
  // still inside the window) is kept, so nothing silently drops out of the
  // filter.
  const platformOptions = [
    { value: "all", label: "All" },
    { value: "tiktok", label: "TikTok" },
    { value: "instagram", label: "Instagram" },
    ...(fleet === "physical" ? [{ value: "facebook", label: "Facebook" }] : []),
  ];
  const platformValue = platform;
  const platformLabel = platformOptions.find((o) => o.value === platformValue)?.label ?? "All";
  const choosePlatform = (v: string) => setPlatform(v as PlatformKey);

  const ctCharacters = [
    ...new Set([...data.characterOptions, ...data.contentTypes.map((t) => t.character)]),
  ].sort();

  return (
    <div className="flex flex-col gap-6">
      {/* Phone: title and the platform switch share the first line, the range
          switch gets its own beneath. `sm:contents` dissolves the pairing above
          that so the desktop header stays the one row it was. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-3">
        <div className="flex min-w-0 items-center justify-between gap-3 sm:contents">
          <h1 className="shrink-0 text-xl font-semibold">Analytics</h1>
          {/* Phone: a dropdown, starting on All (Garreth, 2026-09-28). As a
              row of tabs it ran off the edge on Physical, where Facebook makes
              four, and read "Faceboo" unless you knew to swipe (P13 B6-1). */}
          <div className="sm:hidden">
            <Dropdown label={platformLabel} align="right">
              {(close) => (
                <div role="menu" className="flex flex-col gap-0.5">
                  {platformOptions.map((o) => {
                    const on = o.value === platformValue;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={on}
                        onClick={() => {
                          choosePlatform(o.value);
                          close();
                        }}
                        className="flex h-11 items-center gap-2.5 rounded-nested px-2 text-left text-sm transition-colors hover:bg-card-raised"
                      >
                        <span className="flex size-5 shrink-0 items-center justify-center text-accent">
                          {on && <Check className="size-3.5" />}
                        </span>
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </Dropdown>
          </div>
          {/* From `sm:` up the tabs fit, and stay as they were. */}
          <div className="hidden sm:contents">
            <FilterPills
              inline
              value={platformValue}
              onChange={choosePlatform}
              options={platformOptions}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          {/* The Deep side is always the last 30 days and says its own date. */}
          {mode === "overview" && (
            <>
              {/* Not real-time: both perf tables are filled by scheduled ingests. */}
              <span className={cn("text-xs whitespace-nowrap text-text-muted", loading && "animate-pulse")}>
                {loading ? "updating…" : `as of ${formatEtDate(data.lastIngest)}`}
              </span>
              <FilterPills
                value={range}
                onChange={(v) => setRange(v as RangeKey)}
                options={RANGES.map((r) => ({ value: r.key, label: r.label }))}
              />
            </>
          )}
          <FilterPills
            inline
            value={mode}
            onChange={setMode}
            options={[
              { value: "overview", label: "Overview" },
              { value: "deep", label: "Deep" },
            ]}
          />
        </div>
      </div>

      {mode === "deep" && <FleetDeepSide key={fleet} platform={platform} demo={demoDeep} />}

      {/* The Overview stays mounted while Deep shows, so switching back is
          instant and the charts keep their measurements. */}
      <div className={cn("flex flex-col gap-6", mode === "deep" && "hidden")}>
      {showingOtherSlice && (
        <div
          role="status"
          className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-text"
        >
          {failedKey
            ? "That range could not be loaded."
            : "That range has not loaded."}{" "}
          <strong>Everything below is still {loadedLabel}</strong> — not the
          selection above. Switch again to retry.
        </div>
      )}

      <div className="flex flex-col gap-3">
        {/* While a range or platform switch is in flight, everything below is
            derived from `data` and so is genuinely stale — show the same
            skeleton the route uses rather than the old numbers.

            The real tree is hidden rather than unmounted: the charts keep their
            layout measurements, so the new data draws straight in instead of
            ResponsiveContainer re-measuring from zero on every switch.

            TopPostsCard stays outside — it holds its own range and does not
            reload with this one. */}
        {loading && (
          <AnalyticsSkeleton
            accountRows={data.accounts.length || 12}
            contentTypeRows={data.contentTypes.length || 7}
          />
        )}
        <div className={cn("flex flex-col gap-3", loading && "hidden")}>
          {/* Bento: best account over a 2x2 of metrics, with the trend beside it. */}
          {/* 2:3 split — the trend needs more width than the bento beside it. */}
          <div className="grid gap-3 xl:grid-cols-5">
            <div className="flex flex-col gap-3 xl:col-span-2">
              <BestAccountTile data={data} />
              <div className="grid grid-cols-2 gap-3">
                <MetricTile
                  id="posts"
                  label="Posts"
                  value={nf(s.posts)}
                  delta={data.deltas.posts}
                  spark={series.map((d) => d.posts)}
                />
                <MetricTile
                  id="views"
                  label="Total views"
                  value={compact(s.views)}
                  delta={data.deltas.views}
                  spark={series.map((d) => d.views)}
                />
                <MetricTile
                  id="avg"
                  label="Avg views"
                  value={nf(s.avgViews)}
                  delta={data.deltas.avgViews}
                  spark={series.map((d) => d.avgViews)}
                />
                <MetricTile
                  id="eng"
                  label="Engagement rate"
                  value={`${s.engagementRate.toFixed(2)}%`}
                  delta={data.deltas.engagementRate}
                  spark={series.map((d) => d.engagementRate)}
                />
              </div>
            </div>

            <DashCard
              title="Views"
              className="min-h-full xl:col-span-3"
              toolbar={
                <FilterPills
                  value={metric}
                  onChange={(v) => setMetric(v as Metric)}
                  options={[
                    { value: "avg", label: "Average" },
                    { value: "total", label: "Total" },
                  ]}
                />
              }
              actions={<TrendLegend data={series} platform={platform} metric={metric} />}
            >
              <ViewsTrend data={series} platform={platform} metric={metric} />
            </DashCard>
          </div>

          <div className="grid gap-3 xl:grid-cols-5">
            {/* min-w-0: a grid item refuses to shrink below its content by
                default, so the widest thing inside these two was stretching the
                column past the viewport and taking the whole page with it. */}
            <DashCard title="Avg views by character" className="min-w-0 xl:col-span-2">
              <CharacterBars data={data} />
            </DashCard>
            <DashCard
              className="min-w-0 xl:col-span-3"
              title="Top content types per character"
              toolbar={
                <FilterPills
                  value={ctChar}
                  onChange={setCtChar}
                  options={[
                    { value: "all", label: "All" },
                    ...ctCharacters.map((c) => ({ value: c, label: c.replace("Character ", "Char ") })),
                  ]}
                />
              }
            >
              <ContentTypes data={data} only={ctChar} />
            </DashCard>
          </div>

          <Card className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Account performance</h2>
              <span className="text-xs tnum text-text-muted">{data.accounts.length} accounts</span>
            </div>
            <AccountPerformance rows={data.accounts} />
          </Card>
        </div>

        {/* Inside the view, not beside it on the page, so it can read the
            platform pills above rather than needing a second set. */}
        <TopPostsCard platform={platform} />
        {/* Every post in a From/To range, and its CSV (Garreth 2026-12-09).
            Last, because it is the longest thing on the page. */}
        <AllPostsCard platform={platform} />
      </div>
      </div>
    </div>
  );
}
