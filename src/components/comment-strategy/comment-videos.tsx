"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Film, Loader2, Play, Plus, RotateCw, Rows, SquaresFour } from "@/components/ui/icons";
import { InstagramIcon } from "@/components/ui/brand-icons";
import { DashCard } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { StatusPill } from "@/components/ui/pill";
import { Skeleton } from "@/components/ui/skeleton";
import { KIND_LABEL, Modal, OUTLINE_BUTTON, compact, contentTypeLabel } from "@/components/comments/shared";
import { etDateTime } from "@/lib/data/format";
import type { CommentVideo } from "@/lib/data/comment-videos";
import { cn } from "@/lib/utils";

/** Two rows on a computer. */
const FIRST = 10;
/** While comments are being written or bought, the list looks again this often. */
const LOOK_AGAIN_MS = 30_000;

const PRIMARY = "inline-flex items-center justify-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-bg transition-opacity disabled:opacity-40";

type Layout = "tiles" | "list";
type Filter = "all" | "todo" | "bought";
const NEEDS_HER = new Set<CommentVideo["state"]>(["add", "review", "failed"]);
const matches = (v: CommentVideo, f: Filter) => f === "all" || (f === "todo" ? NEEDS_HER.has(v.state) : v.state === "bought");

async function post(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.error ?? `HTTP ${res.status}`);
}

/**
 * Top picks (2026-12-29): the last 7 days' first-hour picks and
 * the posts already winning, as tiles drawn like Top posts, or as a list. Each one carries its next
 * step, and the button gives way to where the order is once it is bought.
 */
export function CommentVideos({ videos, buyingOn }: { videos: CommentVideo[] | { error: string }; buyingOn: boolean }) {
  const router = useRouter();
  const [layout, setLayout] = useState<Layout>("tiles");
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const [reviewing, setReviewing] = useState<CommentVideo | null>(null);
  const [covers, setCovers] = useState<Record<string, string | null>>({});
  const asked = useRef(new Set<number>());

  const list = "error" in videos ? [] : videos;
  const matching = list.filter((v) => matches(v, filter));
  const shown = showAll ? matching : matching.slice(0, FIRST);

  const shownIds = shown.map((v) => v.id).join(",");
  useEffect(() => {
    const ids = shownIds.split(",").map(Number).filter((id) => id && !asked.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    const none = Object.fromEntries(ids.map((id) => [id, null]));
    fetch(`/api/comment-strategy/covers?ids=${ids.join(",")}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setCovers((cur) => ({ ...cur, ...none, ...(d.covers ?? {}) })))
      .catch(() => setCovers((cur) => ({ ...cur, ...none })));
  }, [shownIds]);

  const moving = list.some((v) => v.state === "writing" || v.state === "buying");
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => router.refresh(), LOOK_AGAIN_MS);
    return () => clearInterval(t);
  }, [moving, router]);

  const count = (f: Filter) => list.filter((v) => matches(v, f)).length;
  return (
    <DashCard
      title="Top picks"
      headerAction={
        <FilterPills
          inline
          value={layout}
          onChange={setLayout}
          options={[
            { value: "tiles", label: "Tiles", icon: <SquaresFour className="size-3.5" /> },
            { value: "list", label: "List", icon: <Rows className="size-3.5" /> },
          ]}
        />
      }
      toolbar={
        <FilterPills
          value={filter}
          onChange={(f) => {
            setFilter(f);
            setShowAll(false);
          }}
          options={[
            { value: "all", label: `All ${count("all")}` },
            { value: "todo", label: `To do ${count("todo")}` },
            { value: "bought", label: `Bought ${count("bought")}` },
          ]}
        />
      }
    >
      {"error" in videos ? (
        <p className="text-sm text-text-muted">{videos.error}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {shown.length === 0 ? (
            <EmptyState icon={Film} compact>
              {filter === "bought" ? "No comments bought this week" : "No videos to add comments to"}
            </EmptyState>
          ) : layout === "tiles" ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
              {shown.map((v) => (
                <VideoCard key={v.id} video={v} cover={covers[v.id]} buyingOn={buyingOn} onReview={() => setReviewing(v)} />
              ))}
            </div>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {shown.map((v) => (
                <VideoRow key={v.id} video={v} cover={covers[v.id]} buyingOn={buyingOn} onReview={() => setReviewing(v)} />
              ))}
            </ul>
          )}
          {matching.length > FIRST && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className={cn(OUTLINE_BUTTON, "self-center")}>
              {showAll ? "Show fewer" : `Show all ${matching.length}`}
            </button>
          )}
        </div>
      )}
      {reviewing && <ReviewModal video={reviewing} onClose={() => setReviewing(null)} />}
    </DashCard>
  );
}

interface VideoProps {
  video: CommentVideo;
  /** Undefined while it loads, null when there is none. */
  cover: string | null | undefined;
  buyingOn: boolean;
  onReview: () => void;
}

const FROM_LABEL: Record<CommentVideo["from"], string> = { winning: "Winning", predicted: "Predicted" };
const timesUsual = (v: CommentVideo) => (v.timesUsual === null ? null : `${v.timesUsual.toFixed(v.timesUsual < 10 ? 1 : 0)}x usual`);

/** Fills its box, which has to be `relative` and a `group`. */
function Cover({ account, cover, iconClass }: { account: string; cover: string | null | undefined; iconClass: string }) {
  return cover ? (
    // eslint-disable-next-line @next/next/no-img-element -- Instagram cover URLs, many CDN subdomains
    <img src={cover} alt={`${account}'s post`} className="absolute inset-0 size-full object-cover transition-transform group-hover:scale-105" />
  ) : cover === undefined ? (
    <Skeleton className="absolute inset-0 rounded-none" />
  ) : (
    <div className="absolute inset-0 flex items-center justify-center bg-linear-135 from-card-raised to-card">
      <Play className={cn("text-text-muted", iconClass)} />
    </div>
  );
}

/** The same video on one line. On a phone the views go under the name, and the tag and button under those. */
function VideoRow({ video: v, cover, buyingOn, onReview }: VideoProps) {
  const times = timesUsual(v);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <a href={v.permalink ?? undefined} target="_blank" rel="noreferrer" className="group flex min-w-0 flex-1 basis-60 items-center gap-3">
        <span className="relative block aspect-[9/16] w-10 shrink-0 overflow-hidden rounded-[6px] border border-border bg-card-raised">
          <Cover account={v.account} cover={cover} iconClass="size-4" />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <InstagramIcon className="size-3.5 shrink-0" />
            <span className="truncate">{v.account}</span>
            <ExternalLink className="size-3.5 shrink-0 text-text-muted group-hover:text-text-primary" />
          </span>
          <span className="truncate text-xs text-text-muted tnum">
            {v.contentType ? contentTypeLabel(v.contentType) : "Not linked"} · {etDateTime(v.postedAt)}
          </span>
          <span className="truncate text-xs tnum sm:hidden">
            <span className="font-semibold">{compact(v.views)} views</span>
            {times && <span className="text-text-muted"> · {times}</span>}
          </span>
        </span>
      </a>
      <span className="w-24 shrink-0 max-sm:w-auto max-sm:pl-[52px]">
        <StatusPill tone={v.from === "winning" ? "accent" : "info"}>{FROM_LABEL[v.from]}</StatusPill>
      </span>
      <span className="w-24 shrink-0 text-right tnum max-sm:hidden">
        <span className="block text-sm font-semibold">{compact(v.views)} views</span>
        {times && <span className="block text-xs text-text-muted">{times}</span>}
      </span>
      <div className="shrink-0 max-sm:ml-auto sm:w-40">
        <NextStep video={v} buyingOn={buyingOn} onReview={onReview} inRow />
      </div>
    </li>
  );
}

function VideoCard({ video: v, cover, buyingOn, onReview }: VideoProps) {
  const times = timesUsual(v);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <a
        href={v.permalink ?? undefined}
        target="_blank"
        rel="noreferrer"
        className="group relative flex aspect-[9/16] flex-col justify-end overflow-hidden rounded-nested border border-border bg-card-raised"
      >
        <Cover account={v.account} cover={cover} iconClass="size-8" />
        <div className="absolute inset-0 bg-linear-0 from-black/80 via-black/10 to-transparent" />
        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white">
          {FROM_LABEL[v.from]}
        </span>
        <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-white text-black shadow">
          <InstagramIcon className="size-3" />
        </span>
        <div className="relative z-10 flex items-end justify-between gap-1 p-2 text-white">
          <div className="min-w-0">
            <div className="text-sm leading-none font-semibold tnum">{compact(v.views)} views</div>
            <div className="mt-1 truncate text-[10px] text-white/70">{v.account}</div>
            {times && <div className="truncate text-[10px] text-white/70 tnum">{times}</div>}
          </div>
          <ExternalLink className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      </a>
      <NextStep video={v} buyingOn={buyingOn} onReview={onReview} />
    </div>
  );
}

/** The video's button, or where its comments are when there is nothing to press. As wide as its tile, or its own size at the end of a list row. */
function NextStep({ video: v, buyingOn, onReview, inRow = false }: { video: CommentVideo; buyingOn: boolean; onReview: () => void; inRow?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await post(url, body);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not saved");
    } finally {
      setBusy(false);
    }
  }

  const pill = (tone: "info" | "ok" | "warn", label: string) => <StatusPill tone={tone} className={inRow ? undefined : "self-center"}>{label}</StatusPill>;
  return (
    <div className={cn("flex flex-col gap-1", inRow ? "items-end text-right" : "text-center")}>
      {v.state === "add" ? (
        <button type="button" disabled={busy || !buyingOn} title={buyingOn ? undefined : "Auto-buy is off"} onClick={() => void run("/api/comment-strategy/winner", { id: v.id })} className={PRIMARY}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />} Add comments
        </button>
      ) : v.state === "review" ? (
        <button type="button" onClick={onReview} className={PRIMARY}>
          <Check className="size-3.5" /> Review
        </button>
      ) : v.state === "failed" ? (
        <button type="button" disabled={busy} onClick={() => void run("/api/comments/regenerate", { setIds: [v.setId] })} className={cn(OUTLINE_BUTTON, "justify-center")}>
          <RotateCw className={cn("size-3.5", busy && "animate-spin")} /> Try again
        </button>
      ) : v.state === "writing" ? (
        pill("info", "Writing")
      ) : v.state === "buying" ? (
        pill("warn", "Buying")
      ) : (
        pill("ok", v.landed > 0 ? `${v.landed} of ${v.ordered} landed` : "Bought")
      )}
      {v.state === "review" && v.closesAt && <span className="text-[11px] text-text-muted tnum">by {etDateTime(v.closesAt)} ET</span>}
      {v.state === "failed" && <span className="text-[11px] text-text-muted">Writing failed</span>}
      {v.state === "buying" && v.note && <span className="text-[11px] text-text-muted">{v.note}</span>}
      {error && <span className="text-[11px] text-danger">{error}</span>}
    </div>
  );
}

/** Every comment to read, then yes or no: the same choice as her To-do task. */
function ReviewModal({ video: v, onClose }: { video: CommentVideo; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"approve" | "skip" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(action: "approve" | "skip") {
    setBusy(action);
    setError(null);
    try {
      await post("/api/comment-strategy/approve", { setId: v.setId, action });
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not saved");
      setBusy(null);
    }
  }

  const bought = v.comments.filter((c) => c.kind !== "her_reply");
  const reply = v.comments.filter((c) => c.kind === "her_reply");
  return (
    <Modal
      title={v.account}
      subtitle={v.contentType ? contentTypeLabel(v.contentType) : undefined}
      onClose={busy ? () => {} : onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          {error && <span className="mr-auto text-sm text-danger">{error}</span>}
          <button type="button" disabled={busy !== null} onClick={() => void decide("skip")} className={cn(OUTLINE_BUTTON, "px-4 py-2 text-sm")}>
            {busy === "skip" && <Loader2 className="size-4 animate-spin" />} Don&apos;t buy
          </button>
          <button type="button" disabled={busy !== null} onClick={() => void decide("approve")} className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-bg transition-opacity disabled:opacity-40">
            {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve and buy
          </button>
        </div>
      }
    >
      <ul className="flex flex-col divide-y divide-border/60">
        {[...bought, ...reply].map((c, i) => (
          <li key={i} className="py-2.5">
            <p className="text-sm break-words">{c.text}</p>
            <span className="text-xs text-text-muted">{KIND_LABEL[c.kind] ?? c.kind}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
