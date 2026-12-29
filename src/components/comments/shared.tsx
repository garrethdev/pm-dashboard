"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, RotateCw, X } from "@/components/ui/icons";
import type { SortDir } from "@/components/ui/sort-button";
import { StatusPill, type PillTone } from "@/components/ui/pill";
import type { CommentItem, CommentSet, CommentSetStatus } from "@/lib/data/comments";
import { cn } from "@/lib/utils";

/** Pieces the Comment Generator's pages share (2026-12-01). */

export const KIND_LABEL: Record<string, string> = {
  real: "Looks real",
  conversation: "Starts a conversation",
  challenge: "Challenges her",
  her_reply: "Her reply",
  planted_story: "Planted story",
};

export const SOURCE_LABEL: Record<string, string> = {
  copied: "Copied",
  reworded: "Reworded",
  written: "Written",
};

const SOURCE_TONE: Record<string, PillTone> = { copied: "ok", reworded: "info", written: "gray" };

/** "story_wall_video" → "Story wall video"; an unlinked post reads as such. */
export function contentTypeLabel(ct: string): string {
  if (ct === "unlinked") return "Not linked";
  const s = ct.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function statusPill(set: Pick<CommentSet, "status" | "orderStatus">): { tone: PillTone; label: string } {
  if (set.orderStatus === "placing") return { tone: "warn", label: "Buying" };
  const map: Record<CommentSetStatus, { tone: PillTone; label: string }> = {
    writing: { tone: "accent", label: "Writing" },
    drafted: { tone: "warn", label: "To approve" },
    approved: { tone: "info", label: "Approved" },
    failed: { tone: "danger", label: "Failed" },
    ordered: { tone: "ok", label: "Bought" },
    delivered: { tone: "ok", label: "Delivered" },
    skipped: { tone: "gray", label: "Skipped" },
    control: { tone: "gray", label: "No comments" },
  };
  return map[set.status] ?? { tone: "gray", label: set.status };
}

export function StatusChip({ set }: { set: Pick<CommentSet, "status" | "orderStatus"> }) {
  const p = statusPill(set);
  return <StatusPill tone={p.tone}>{p.label}</StatusPill>;
}

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title={done ? "Copied" : "Copy"}
      aria-label="Copy comment"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          /* clipboard refused (no focus, or an old browser): nothing to undo */
        }
      }}
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-nested text-text-muted transition-colors hover:bg-card-raised hover:text-text-primary",
        done && "text-ok hover:text-ok",
        className,
      )}
    >
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

/**
 * The comments of one set, in posting order, with her reply last. Each row:
 * an optional tick box, the comment, where it came from, copy, and an optional
 * regenerate. A reworded comment shows the real one it came from on hover.
 */
export function CommentRows({
  items,
  selected,
  onToggle,
  onRegenerate,
  rewriting,
  disabled,
}: {
  items: CommentItem[];
  /** Positions ticked; omit to hide the tick boxes. */
  selected?: Set<number>;
  onToggle?: (position: number) => void;
  onRegenerate?: (position: number) => void;
  /** Positions being rewritten right now. */
  rewriting?: number[] | null;
  disabled?: boolean;
}) {
  const ordered = [...items.filter((i) => i.kind !== "her_reply"), ...items.filter((i) => i.kind === "her_reply")];
  return (
    <ul className="flex flex-col divide-y divide-border/60">
      {ordered.map((item) => {
        const busy = rewriting?.includes(item.position) ?? false;
        const reply = item.kind === "her_reply";
        return (
          <li key={item.position} className={cn("flex items-start gap-3 py-2.5", reply && "mt-1 rounded-nested bg-card-raised/50 px-2")}>
            {selected && onToggle && (
              <input
                type="checkbox"
                aria-label={`Select comment ${item.position}`}
                checked={selected.has(item.position)}
                disabled={disabled || busy}
                onChange={() => onToggle(item.position)}
                className="mt-2 size-4 shrink-0 accent-[var(--accent)]"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm break-words", busy && "animate-pulse text-text-muted")}>{item.text}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                <span>{KIND_LABEL[item.kind] ?? item.kind}</span>
                {item.source && (
                  <span title={item.sourceText && item.source !== "copied" ? `From: ${item.sourceText}` : undefined}>
                    <StatusPill tone={SOURCE_TONE[item.source] ?? "gray"}>{SOURCE_LABEL[item.source]}</StatusPill>
                  </span>
                )}
                {reply && <span>· post from her own account</span>}
              </div>
            </div>
            {onRegenerate && (
              <button
                type="button"
                title="Regenerate this comment"
                aria-label="Regenerate this comment"
                disabled={disabled || busy}
                onClick={() => onRegenerate(item.position)}
                className="flex size-8 shrink-0 items-center justify-center rounded-nested text-text-muted transition-colors hover:bg-card-raised hover:text-text-primary disabled:opacity-40"
              >
                <RotateCw className={cn("size-4", busy && "animate-spin")} />
              </button>
            )}
            <CopyButton text={item.text} />
          </li>
        );
      })}
    </ul>
  );
}

/** The dimmed backdrop and panel every window on these pages uses. */
export function Modal({
  title,
  subtitle,
  onClose,
  wide,
  children,
  footer,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal
        className={cn(
          "flex max-h-[88vh] w-full flex-col rounded-card border border-border glass-overlay",
          wide ? "max-w-5xl" : "max-w-xl",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border p-5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{title}</h2>
            {subtitle && <div className="mt-0.5 text-xs text-text-muted">{subtitle}</div>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-border p-4">{footer}</div>}
      </div>
    </div>
  );
}

export const compact = (n: number | null) =>
  n === null ? "—" : new Intl.NumberFormat("en-US", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);

/** A column label that sorts its column: highest first, then lowest, then off (the dashboard's usual cycle). */
export function SortHeader({
  label,
  active,
  dir,
  onClick,
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  align?: "left" | "right";
}) {
  const Icon = active ? (dir === "desc" ? ArrowDown : ArrowUp) : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      title={active ? (dir === "desc" ? "Highest first, click for lowest" : "Lowest first, click to reset") : `Sort by ${label.toLowerCase()}`}
      className={cn(
        "inline-flex items-center gap-1 font-medium whitespace-nowrap transition-colors hover:text-text-primary",
        active ? "text-accent" : "text-text-muted",
        align === "right" && "flex-row-reverse",
      )}
    >
      {label} <Icon className={cn("size-3", !active && "opacity-60")} />
    </button>
  );
}

/** The grey outline button these pages use for secondary actions. */
export const OUTLINE_BUTTON =
  "inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:border-text-muted disabled:opacity-40";

/**
 * The name to show for an account. Facebook handles are profile numbers
 * (e.g. 61588857961279), so a handle that is only digits shows the account's
 * name instead; every other handle is shown as it is.
 */
export function accountLabel(handle: string | null, name: string | null | undefined): string {
  if (!handle) return name ?? "—";
  return /^\d+$/.test(handle) && name ? name : handle;
}

/** The phone as a small numbered circle ("Iphone 3" → 3); the full name shows on hover. */
export function PhoneBadge({ phone }: { phone: string | null }) {
  if (!phone) return null;
  const n = phone.match(/\d+/)?.[0] ?? phone.slice(0, 1).toUpperCase();
  return (
    <span
      title={phone}
      aria-label={phone}
      className="flex size-4 shrink-0 items-center justify-center rounded-full border border-text-muted/60 text-[10px] leading-none font-semibold text-text-muted tnum"
    >
      {n}
    </span>
  );
}
