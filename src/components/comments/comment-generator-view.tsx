"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChatCircleDots, ExternalLink, Loader2, ShoppingCart, Sparkle, X } from "@/components/ui/icons";
import { CtaButton } from "@/components/ui/cta-button";
import { DashCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { cycleSort, type SortDir } from "@/components/ui/sort-button";
import { etDateTime } from "@/lib/data/format";
import type { CommentSet } from "@/lib/data/comments";
import { BuyModal } from "./buy-modal";
import { GeneratePanel } from "./generate-panel";
import { CommentRows, Modal, SortHeader, StatusChip, accountLabel, contentTypeLabel } from "./shared";

export type PastSet = CommentSet & { commentCount: number };

/**
 * The Comment Generator page (2026-12-01): the Generate button on top, which
 * opens the Generate section above Generation History (and becomes Cancel
 * while it is open), and every post that has comments below. A row opens its
 * comments in a window.
 */
export function CommentGeneratorView({ sets }: { sets: PastSet[] }) {
  const [generating, setGenerating] = useState(false);
  const [open, setOpen] = useState<PastSet | null>(null);
  // Buy from the history (2026-12-02): mainly for a set written before its post went out, whose link is asked for in the window.
  const [buying, setBuying] = useState<PastSet | null>(null);
  const router = useRouter();
  const [dateDir, setDateDir] = useState<{ key: "date"; dir: SortDir } | null>({ key: "date", dir: "desc" });

  const history = useMemo(() => {
    if (!dateDir) return sets;
    const t = (s: PastSet) => new Date(s.updatedAt).getTime();
    return [...sets].sort((a, b) => (dateDir.dir === "desc" ? t(b) - t(a) : t(a) - t(b)));
  }, [sets, dateDir]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Generator</h1>
        {generating ? (
          <button
            type="button"
            onClick={() => setGenerating(false)}
            className="inline-flex items-center gap-2 rounded-full border border-border px-[22px] py-[10px] text-[0.85rem] font-medium text-text-primary transition-colors hover:border-text-muted"
          >
            <X className="size-4" /> Cancel
          </button>
        ) : (
          <CtaButton onClick={() => setGenerating(true)}>
            <span className="inline-flex items-center gap-2">
              <Sparkle className="size-4" /> Generate Custom Comments
            </span>
          </CtaButton>
        )}
      </div>

      {generating && <GeneratePanel />}

      <DashCard title="Generation History">
        {sets.length === 0 ? (
          <EmptyState icon={ChatCircleDots}>No custom comments yet.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
              <thead>
                <tr className="text-left text-xs text-text-muted">
                  <th className="pb-2 font-medium">Account</th>
                  <th className="pb-2 font-medium">Content type</th>
                  <th className="pb-2 font-medium">Post</th>
                  <th className="pb-2 font-medium">Comments</th>
                  <th className="pb-2">
                    <SortHeader label="Date" active={!!dateDir} dir={dateDir?.dir ?? "desc"} onClick={() => setDateDir((d) => cycleSort(d, "date"))} />
                  </th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="w-24 pb-2" />
                </tr>
              </thead>
              <tbody>
                {history.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setOpen(s)}
                    className="cursor-pointer border-t border-border transition-colors hover:bg-card-raised/50"
                  >
                    <td className="py-3">
                      <span className="flex min-w-0 items-center gap-1.5 font-medium">
                        <PlatformIcon platform={s.platform} className="size-3.5 shrink-0" />
                        <span className="truncate">{accountLabel(s.account, s.accountName)}</span>
                      </span>
                    </td>
                    <td className="truncate py-3 text-text-muted">{contentTypeLabel(s.contentType)}</td>
                    <td className="truncate py-3 text-text-muted">{s.contentId}</td>
                    <td className="py-3 tnum">{s.commentCount}</td>
                    <td className="py-3 whitespace-nowrap text-text-muted tnum">{etDateTime(s.updatedAt)}</td>
                    <td className="py-3">
                      <StatusChip set={s} />
                    </td>
                    <td className="py-3 text-right">
                      {s.status === "drafted" && s.batchId && s.commentCount > 0 && (
                        <Link
                          href={`/comment-generator/batch/${s.batchId}`}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center rounded-full border border-border px-3 py-1 text-xs font-medium transition-colors hover:border-accent hover:text-accent"
                        >
                          Review
                        </Link>
                      )}
                      {s.status === "approved" && s.orderStatus === null && s.commentCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBuying(s);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium transition-colors hover:border-accent hover:text-accent"
                        >
                          <ShoppingCart className="size-3.5" /> Buy
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>

      {open && <SetModal summary={open} onClose={() => setOpen(null)} />}
      {buying && (
        <BuyModal
          setId={buying.id}
          account={buying.account ? accountLabel(buying.account, buying.accountName) : null}
          onClose={() => setBuying(null)}
          onBought={() => {
            setBuying(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** One post's comments, read when the window opens. */
function SetModal({ summary, onClose }: { summary: PastSet; onClose: () => void }) {
  const [set, setSet] = useState<CommentSet | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/comments/sets/${summary.id}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setSet(body.set as CommentSet);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "The comments could not be read");
      });
    return () => controller.abort();
  }, [summary.id]);

  return (
    <Modal
      title={
        <span className="flex items-center gap-1.5">
          <PlatformIcon platform={summary.platform} className="size-4" />
          {summary.account ? accountLabel(summary.account, summary.accountName) : summary.contentId}
        </span>
      }
      subtitle={[contentTypeLabel(summary.contentType), summary.contentId].join(" · ")}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
          <span className="flex items-center gap-2">
            <StatusChip set={summary} />
            {summary.orderStatus === "placed" && summary.orderCost !== null && (
              <span className="tnum">
                Bought for ${summary.orderCost.toFixed(2)}
                {summary.orderPremium ? ", Premium" : ""}
              </span>
            )}
          </span>
          <span className="flex items-center gap-3">
            {summary.postUrl && (
              <a href={summary.postUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-text-primary">
                Post <ExternalLink className="size-3.5" />
              </a>
            )}
            {summary.batchId && (
              <Link href={`/comment-generator/batch/${summary.batchId}`} className="inline-flex items-center gap-1 text-accent">
                Open batch <ArrowRight className="size-3.5" />
              </Link>
            )}
          </span>
        </div>
      }
    >
      {error && <p className="text-sm text-danger">{error}</p>}
      {!set && !error && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-text-muted">
          <Loader2 className="size-4 animate-spin" /> Loading comments
        </div>
      )}
      {set && (set.items.length ? <CommentRows items={set.items} /> : <p className="text-sm text-text-muted">No comments in this set.</p>)}
    </Modal>
  );
}
