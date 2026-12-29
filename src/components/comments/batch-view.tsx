"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ExternalLink, Loader2, RotateCw, ShoppingCart, Trash, X } from "@/components/ui/icons";
import { Card } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { formatEtDate } from "@/lib/data/format";
import type { CommentSet } from "@/lib/data/comments";
import { cn } from "@/lib/utils";
import { BuyModal } from "./buy-modal";
import { CommentRows, OUTLINE_BUTTON, StatusChip, accountLabel, contentTypeLabel } from "./shared";

const POLL_MS = 3000;
const canEdit = (s: CommentSet) => s.orderStatus === null && (s.status === "drafted" || s.status === "approved" || s.status === "failed");
const inFlight = (s: CommentSet) => s.status === "writing" || s.orderStatus === "placing";

/**
 * One press of Generate (2026-12-01). Each picked post gets a card that fills
 * in as the writer finishes it; the page reads the sets again every few
 * seconds while any is still being written. Comments can be copied one by one,
 * regenerated one, several or all at a time, and a finished card approved,
 * then bought on SocialFlared.
 */
export function BatchView({ batchId, initial }: { batchId: string; initial: CommentSet[] }) {
  const [sets, setSets] = useState<CommentSet[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, Set<number>>>({});
  const [buying, setBuying] = useState<CommentSet | null>(null);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch(`/api/comments/batch/${batchId}`, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setSets(body.sets as CommentSet[]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The batch could not be read");
    }
  }, [batchId]);

  const busy = sets.some(inFlight);
  useEffect(() => {
    if (!busy) return;
    timer.current = setTimeout(reload, POLL_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [busy, sets, reload]);

  const regenerate = async (setIds: string[], positions?: number[]) => {
    if (!setIds.length) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/comments/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setIds, positions }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setSelected((cur) => {
        const next = { ...cur };
        setIds.forEach((id) => delete next[id]);
        return next;
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The comments could not be regenerated");
    } finally {
      setPending(false);
    }
  };

  // A post can be out before anyone adds its link on the To-do: the card takes the link itself (2026-12-02).
  const [links, setLinks] = useState<Record<string, string>>({});
  const addLink = async (setId: string) => {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/comments/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId, postUrl: (links[setId] ?? "").trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setLinks((cur) => {
        const next = { ...cur };
        delete next[setId];
        return next;
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The link could not be saved");
    } finally {
      setPending(false);
    }
  };

  /** Cancel a set being written, discard a written one, or approve it. A removed set leaves the page. */
  const act = async (what: "cancel" | "discard" | "approve", setId: string) => {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/comments/${what}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(what === "approve" ? { setId, approve: true } : { setId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : `The comments could not be ${what === "cancel" ? "cancelled" : what === "discard" ? "discarded" : "approved"}`);
    } finally {
      setPending(false);
    }
  };

  const toggle = (setId: string, position: number) =>
    setSelected((cur) => {
      const s = new Set(cur[setId] ?? []);
      if (s.has(position)) s.delete(position);
      else s.add(position);
      return { ...cur, [setId]: s };
    });

  const written = sets.filter((s) => !(s.status === "writing")).length;
  const editable = sets.filter(canEdit);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/comment-generator" aria-label="Back to Comment Generator" className="text-text-muted hover:text-text-primary">
            <ChevronLeft className="size-5" />
          </Link>
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Custom comments</h1>
          <span className="text-sm text-text-muted tnum">
            {busy ? `${written} of ${sets.length} written` : `${sets.length} ${sets.length === 1 ? "post" : "posts"}`}
          </span>
        </div>
        <button
          type="button"
          disabled={!editable.length || pending}
          onClick={() => regenerate(editable.map((s) => s.id))}
          className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
        >
          <RotateCw className={cn("size-4", pending && "animate-spin")} /> Regenerate all
        </button>
      </div>

      {error && <p className="rounded-nested bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {sets.length === 0 && (
        <p className="py-16 text-center text-sm text-text-muted">
          Nothing left in this batch. <Link href="/comment-generator" className="text-accent">Back to Comment Generator</Link>
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {sets.map((set) => {
          const sel = selected[set.id] ?? new Set<number>();
          const fullRewrite = set.status === "writing" && !set.regenerating;
          return (
            <Card key={set.id} className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium">
                    <PlatformIcon platform={set.platform} className="size-4 shrink-0" />
                    <span className="truncate">{set.account ? accountLabel(set.account, set.accountName) : set.contentId}</span>
                    {set.postUrl && (
                      <a href={set.postUrl} target="_blank" rel="noreferrer" aria-label="Open post" className="shrink-0 text-text-muted hover:text-text-primary">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </span>
                  <span className="truncate text-xs text-text-muted">
                    {[contentTypeLabel(set.contentType), set.contentId, set.postedOn ? formatEtDate(`${set.postedOn}T12:00:00Z`) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <StatusChip set={set} />
              </div>

              {fullRewrite ? (
                <WritingState lines={set.target} />
              ) : set.status === "failed" ? (
                <p className="text-sm break-words text-danger">{failedMessage(set.writerError)}</p>
              ) : (
                <CommentRows
                  items={set.items}
                  selected={canEdit(set) ? sel : undefined}
                  onToggle={(p) => toggle(set.id, p)}
                  onRegenerate={canEdit(set) ? (p) => regenerate([set.id], [p]) : undefined}
                  rewriting={set.regenerating}
                  disabled={pending}
                />
              )}

              {(set.status === "drafted" || set.status === "approved") && set.orderStatus === null && !set.postUrl && (
                <div className="mt-auto flex items-center gap-2">
                  <input
                    type="url"
                    inputMode="url"
                    aria-label="Post link"
                    value={links[set.id] ?? ""}
                    onChange={(e) => setLinks((cur) => ({ ...cur, [set.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (links[set.id] ?? "").trim()) void addLink(set.id);
                    }}
                    placeholder="Post link"
                    disabled={pending}
                    className="min-w-0 flex-1 rounded-full border border-border bg-card-raised px-3 py-1.5 text-sm outline-none placeholder:text-text-placeholder focus:border-accent"
                  />
                  <button
                    type="button"
                    disabled={pending || !(links[set.id] ?? "").trim()}
                    onClick={() => addLink(set.id)}
                    className={OUTLINE_BUTTON}
                  >
                    Add link
                  </button>
                </div>
              )}

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {canEdit(set) && sel.size > 0 && (
                    <button type="button" disabled={pending} onClick={() => regenerate([set.id], [...sel])} className={OUTLINE_BUTTON}>
                      <RotateCw className="size-3.5" /> Regenerate {sel.size} selected
                    </button>
                  )}
                </div>
                {set.orderStatus === "placed" ? (
                  <span className="text-xs text-text-muted tnum">
                    Bought{set.orderCost !== null ? ` for $${set.orderCost.toFixed(2)}` : ""}
                    {set.orderPremium ? ", Premium" : ""}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {set.status === "writing" ? (
                      <button type="button" disabled={pending} onClick={() => act("cancel", set.id)} className={OUTLINE_BUTTON}>
                        <X className="size-3.5" /> Cancel
                      </button>
                    ) : canEdit(set) ? (
                      <>
                        <button type="button" disabled={pending} onClick={() => act("discard", set.id)} className={OUTLINE_BUTTON}>
                          <Trash className="size-3.5" /> Discard
                        </button>
                        <button type="button" disabled={pending} onClick={() => regenerate([set.id])} className={OUTLINE_BUTTON}>
                          <RotateCw className="size-3.5" /> Regenerate
                        </button>
                      </>
                    ) : null}
                    {set.status === "drafted" ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => act("approve", set.id)}
                        className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-black transition-opacity disabled:opacity-40"
                      >
                        <Check className="size-4" /> Approve
                      </button>
                    ) : (
                      <button
                        type="button"
                        // Buying needs the post's link: an upcoming post is bought from Generation History once it is out.
                        disabled={set.status !== "approved" || set.orderStatus !== null || !set.postUrl || pending}
                        title={!set.postUrl ? "Needs the post link" : undefined}
                        onClick={() => setBuying(set)}
                        className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-black transition-opacity disabled:opacity-40"
                      >
                        <ShoppingCart className="size-4" /> Buy on SocialFlared
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {buying && (
        <BuyModal
          setId={buying.id}
          account={buying.account ? accountLabel(buying.account, buying.accountName) : null}
          onClose={() => setBuying(null)}
          onBought={() => {
            setBuying(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}

/** Why a card failed, in a sentence: the writer's raw error carries a service's whole reply. */
function failedMessage(error: string | null): string {
  const e = error ?? "";
  if (/\b402\b|credits|afford/i.test(e)) return "Not written: the AI writing service is out of credit.";
  if (/writing service refused/i.test(e)) return "Not written: the AI writing service refused the request.";
  const first = e.split(";")[0]?.trim();
  return first ? `Not written after three tries: ${first.slice(0, 160)}.` : "Not written after three tries.";
}

/** The card while its comments are being written: a line per comment (up to 12) that shimmers in turn. */
function WritingState({ lines }: { lines: number }) {
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-text-muted">
        <Loader2 className="size-4 animate-spin text-accent" /> Writing comments from the source story
      </div>
      {Array.from({ length: Math.min(lines, 12) }, (_, i) => (
        <div
          key={i}
          className="h-3.5 animate-pulse rounded-full bg-card-raised"
          style={{ width: `${55 + ((i * 37) % 40)}%`, animationDelay: `${i * 120}ms` }}
        />
      ))}
    </div>
  );
}
