"use client";

import { useState } from "react";
import { ChatCircleDots, ExternalLink, Hourglass } from "@/components/ui/icons";
import { DashCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { StatusPill } from "@/components/ui/pill";
import { COMPARE_DAYS, type Pair, type ScoreRow, type TopComment, type TypeComparison } from "@/lib/data/comment-strategy";
import { compact, contentTypeLabel } from "@/components/comments/shared";

const num = (n: number | null) => (n === null ? "—" : compact(n));

/** "Dec 20 to 26" from a week's Sunday. */
function weekLabel(sunday: string): string {
  const start = new Date(`${sunday}T12:00:00Z`);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${day(start)} to ${start.getUTCMonth() === end.getUTCMonth() ? end.getUTCDate() : day(end)}`;
}

/** A week's ten best placed comments by likes, and whether each sat on that week's most-engaged post (2026-12-22). */
export function TopComments({ top }: { top: TopComment[] | { error: string } }) {
  const [week, setWeek] = useState<string | null>(null);
  if ("error" in top) {
    return (
      <DashCard title="Top comments of the week">
        <p className="text-sm text-text-muted">{top.error}</p>
      </DashCard>
    );
  }
  const weeks = [...new Set(top.map((t) => t.week))];
  const shown = week !== null && weeks.includes(week) ? week : weeks[0];
  const rows = top.filter((t) => t.week === shown);
  return (
    <DashCard
      title="Top comments of the week"
      actions={
        weeks.length > 0 && (
          <select
            aria-label="Week"
            value={shown}
            onChange={(e) => setWeek(e.target.value)}
            className="rounded-nested border border-border bg-bg/60 px-2 py-1.5 text-sm text-text-primary tnum"
          >
            {weeks.map((w) => (
              <option key={w} value={w}>
                {weekLabel(w)}
              </option>
            ))}
          </select>
        )
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon={ChatCircleDots}>No comments delivered in the last 5 weeks.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="w-10 pb-2 font-medium">#</th>
                <th className="pb-2 font-medium">Comment</th>
                <th className="w-16 pb-2 text-right font-medium">Likes</th>
                <th className="w-20 pb-2 text-right font-medium">Replies</th>
                <th className="w-52 pb-2 font-medium">Post</th>
                <th className="w-52 pb-2 font-medium">Post engagement</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-t border-border align-top">
                  <td className="py-3 text-text-muted tnum">{t.place}</td>
                  <td className="py-3">{t.comment}</td>
                  <td className="py-3 text-right font-medium tnum">{num(t.likes)}</td>
                  <td className="py-3 text-right tnum">{num(t.replies)}</td>
                  <td className="py-3">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium">
                      <PlatformIcon platform={t.platform} className="size-3.5 shrink-0" />
                      <span className="truncate">{t.account ?? "—"}</span>
                      {t.postUrl && (
                        <a href={t.postUrl} target="_blank" rel="noreferrer" className="shrink-0 text-text-muted hover:text-text-primary" aria-label="Open the post">
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                    </span>
                    <span className="block truncate text-xs text-text-muted">{contentTypeLabel(t.contentType)}</span>
                  </td>
                  <td className="py-3">
                    <span className="flex items-center gap-2 tnum">
                      {num(t.postEngagement)}
                      {t.topPost && <StatusPill tone="ok">Most engaged</StatusPill>}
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

/** Posts with placed comments against the same content type without (2026-12-22). */
export function ByContentType({ comparison }: { comparison: TypeComparison[] | { error: string } }) {
  if ("error" in comparison) {
    return (
      <DashCard title="With and without our comments">
        <p className="text-sm text-text-muted">{comparison.error}</p>
      </DashCard>
    );
  }
  return (
    <DashCard title="With and without our comments" actions={<span className="text-xs text-text-muted">Median per post, last {COMPARE_DAYS} days</span>}>
      {comparison.length === 0 ? (
        <EmptyState icon={ChatCircleDots}>No posts with placed comments in the last {COMPARE_DAYS} days.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="pb-2 font-medium">Content type</th>
                <th className="w-32 pb-2 font-medium">Comments</th>
                <th className="w-20 pb-2 text-right font-medium">Posts</th>
                <th className="w-24 pb-2 text-right font-medium">Likes</th>
                <th className="w-32 pb-2 text-right font-medium">Real comments</th>
                <th className="w-24 pb-2 text-right font-medium">Shares</th>
              </tr>
            </thead>
            {comparison.map((c) => (
              <tbody key={`${c.platform}:${c.contentType}`} className="border-t border-border">
                <Line c={c} side="with" />
                <Line c={c} side="without" />
              </tbody>
            ))}
          </table>
        </div>
      )}
    </DashCard>
  );
}

function Line({ c, side }: { c: TypeComparison; side: keyof Pair }) {
  const own = side === "with";
  return (
    <tr className={own ? "[&_td]:pt-3 [&_td]:pb-1" : "text-text-muted [&_td]:pb-3"}>
      <td>
        {own && (
          <span className="flex min-w-0 items-center gap-1.5 font-medium">
            <PlatformIcon platform={c.platform} className="size-3.5 shrink-0" />
            <span className="truncate">{contentTypeLabel(c.contentType)}</span>
          </span>
        )}
      </td>
      <td>{own ? "Ours placed" : "None placed"}</td>
      <td className="text-right tnum">{own ? c.postsWith : c.postsWithout}</td>
      <td className="text-right tnum">{num(c.likes[side])}</td>
      <td className="text-right tnum">{num(c.comments[side])}</td>
      <td className="text-right tnum">{num(c.shares[side])}</td>
    </tr>
  );
}

const GROUP_LABEL: Record<ScoreRow["group"], string> = {
  got: "Picked, got comments",
  passed: "Passed, no comments",
  rest: "Did not pass",
};

/** Whether the first-hour check finds the winners, and whether the comments add anything (2026-12-29). */
export function Scorecard({ rows }: { rows: ScoreRow[] | { error: string } }) {
  if ("error" in rows) {
    return (
      <DashCard title="Is it working">
        <p className="text-sm text-text-muted">{rows.error}</p>
      </DashCard>
    );
  }
  return (
    <DashCard title="Is it working" actions={<span className="text-xs text-text-muted">Median per post, last {COMPARE_DAYS} days</span>}>
      {rows.length === 0 ? (
        <EmptyState icon={Hourglass}>No posts a day old yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="pb-2 font-medium">First-hour check</th>
                <th className="w-20 pb-2 text-right font-medium">Posts</th>
                <th className="w-24 pb-2 text-right font-medium">First hour</th>
                <th className="w-24 pb-2 text-right font-medium">A day later</th>
                <th className="w-20 pb-2 text-right font-medium">Growth</th>
                <th className="w-28 pb-2 text-right font-medium">A week later</th>
                <th className="w-28 pb-2 text-right font-medium">Reached 10K</th>
                <th className="w-32 pb-2 text-right font-medium">Real comments</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.group} className="border-t border-border">
                  <td className="py-3 font-medium">{GROUP_LABEL[r.group]}</td>
                  <td className="py-3 text-right tnum">{r.posts}</td>
                  <td className="py-3 text-right tnum">{num(r.firstHour === null ? null : Math.round(r.firstHour))}</td>
                  <td className="py-3 text-right tnum">{num(r.dayLater === null ? null : Math.round(r.dayLater))}</td>
                  <td className="py-3 text-right tnum">{r.growth === null ? "—" : `${r.growth.toFixed(1)}x`}</td>
                  <td className="py-3 text-right tnum">{num(r.weekLater === null ? null : Math.round(r.weekLater))}</td>
                  <td className="py-3 text-right tnum">
                    {r.reached10k} of {r.posts}
                  </td>
                  <td className="py-3 text-right tnum">{r.realComments === null ? "—" : r.realComments.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashCard>
  );
}
