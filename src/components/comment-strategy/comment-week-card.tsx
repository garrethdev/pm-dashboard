"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/comments/shared";
import { DashCard } from "@/components/ui/card";
import { CtaButton } from "@/components/ui/cta-button";
import { Gear, Loader2 } from "@/components/ui/icons";
import { parseCommentTarget, postsCovered, type CommentTarget, type CommentWeek } from "@/lib/data/comment-week";
import { cn } from "@/lib/utils";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Bought comments this week against the target, drawn like Posting on the dashboard (2026-12-29). The gear changes the target. */
export function CommentWeekCard({ week, target, commentsPerPost }: { week: CommentWeek | { error: string }; target: CommentTarget; commentsPerPost: number }) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <DashCard
        title="Bought comments this week"
        headerAction={
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Change the weekly target"
            title="Change target"
            className="flex size-7 items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-text-muted/50 hover:text-text-primary"
          >
            <Gear className="size-3.5" />
          </button>
        }
      >
        {"error" in week ? (
          <p className="text-sm text-text-muted">{week.error}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Tile title="Posts" amount={String(week.posts)} of={String(target.posts)} aside={`${week.comments.toLocaleString("en-US")} comments`} done={week.posts / target.posts} goal />
            <Tile title="Spent" amount={usd(week.spent)} of={usd(target.budget)} done={target.budget ? week.spent / target.budget : 0} />
          </div>
        )}
      </DashCard>
      {editing && <TargetModal current={target} commentsPerPost={commentsPerPost} onClose={() => setEditing(false)} />}
    </>
  );
}

function Tile({ title, amount, of, aside, done, goal = false }: { title: string; amount: string; of: string; aside?: string; done: number; goal?: boolean }) {
  const pct = Math.min(done * 100, 100);
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-nested border border-border bg-card-raised/60 p-3.5">
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-text-muted">
        {title}
        {aside && <span className="tnum">{aside}</span>}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-1.5 tnum">
        <span className="text-2xl font-semibold text-text-primary">{amount}</span>
        <span className="text-xs text-text-muted">of {of}</span>
      </span>
      <span className="mt-auto block h-3.5 w-full shrink-0 overflow-hidden rounded-[4px] bg-text-muted/20">
        {/* Reaching the target is good news; reaching the budget stops the buying. */}
        <span className={cn("block h-full rounded-[4px]", pct < 100 ? "bg-accent" : goal ? "bg-ok" : "bg-danger")} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function TargetModal({ current, commentsPerPost, onClose }: { current: CommentTarget; commentsPerPost: number; onClose: () => void }) {
  const router = useRouter();
  const [posts, setPosts] = useState(String(current.posts));
  const [budget, setBudget] = useState(String(current.budget));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = parseCommentTarget(Number(posts), Number(budget));
  const covers = target ? postsCovered(target.budget, commentsPerPost) : null;
  const same = target?.posts === current.posts && target.budget === current.budget;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comment-strategy/target", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Not saved (HTTP ${res.status}).`);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Not saved");
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex flex-col gap-1.5 text-xs text-text-muted">
      {label}
      <input
        type="text"
        inputMode="numeric"
        value={value}
        maxLength={4}
        disabled={busy}
        onChange={(e) => set(e.target.value.replace(/[^0-9]/g, ""))}
        className="w-full rounded-nested border border-border bg-bg/60 px-3 py-2 text-sm text-text-primary outline-none tnum focus:border-accent"
      />
    </label>
  );
  return (
    <Modal title="Weekly target" onClose={busy ? () => {} : onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        {field("Posts with bought comments", posts, setPosts)}
        {field("Budget in dollars", budget, setBudget)}
        {target && covers !== null && covers < target.posts && (
          <p className="text-xs text-warn tnum">
            {usd(target.budget)} pays for {covers} posts
          </p>
        )}
        {error && <p className="rounded-nested bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
        <div className="flex justify-end">
          <CtaButton type="submit" disabled={busy || !target || same}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Save
          </CtaButton>
        </div>
      </form>
    </Modal>
  );
}
