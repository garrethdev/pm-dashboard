"use client";

import { useEffect, useState } from "react";
import { Loader2, ShoppingCart } from "@/components/ui/icons";
import { Modal } from "./shared";

interface Quote {
  quantity: number;
  service: string;
  premiumNote: string | null;
  minQuantity: number;
  maxQuantity: number;
  cost: number;
  costPremium: number;
  balance: number;
  postUrl: string | null;
}

const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Buying one set on SocialFlared (2026-12-01): the Premium switch, the price
 * either way, the wallet, and one Buy button. Nothing is ordered until it is
 * pressed, and the server refuses a second order for the same set.
 */
export function BuyModal({
  setId,
  account,
  onClose,
  onBought,
}: {
  setId: string;
  account: string | null;
  onClose: () => void;
  onBought: () => void;
}) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [premium, setPremium] = useState(false);
  const [busy, setBusy] = useState(false);
  // A set made before its post went out has no link yet: the window asks for it (2026-12-02).
  const [link, setLink] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/comments/order?setId=${encodeURIComponent(setId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setQuote(body as Quote);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "SocialFlared could not be reached");
      });
    return () => controller.abort();
  }, [setId]);

  const cost = quote ? (premium ? quote.costPremium : quote.cost) : 0;
  const short = quote ? cost > quote.balance : false;
  const outOfRange = quote ? quote.quantity < quote.minQuantity || quote.quantity > quote.maxQuantity : false;

  const buy = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comments/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId, premium, postUrl: quote?.postUrl ? undefined : link.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      onBought();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The order did not go through");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Buy on SocialFlared"
      subtitle={account ?? undefined}
      onClose={busy ? () => {} : onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-full px-4 py-2 text-sm text-text-muted hover:text-text-primary">
            Cancel
          </button>
          <button
            type="button"
            onClick={buy}
            disabled={!quote || busy || short || outOfRange || (!quote.postUrl && !/^https?:\/\/\S+$/.test(link.trim()))}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-black transition-opacity disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ShoppingCart className="size-4" />}
            Buy {quote ? `for ${usd(cost)}` : ""}
          </button>
        </div>
      }
    >
      {!quote && !error && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-text-muted">
          <Loader2 className="size-4 animate-spin" /> Getting the price
        </div>
      )}
      {quote && (
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-text-muted">Service</dt>
            <dd className="text-right">{quote.service}</dd>
            <dt className="text-text-muted">Comments</dt>
            <dd className="text-right tnum">{quote.quantity}</dd>
            <dt className="text-text-muted">Wallet</dt>
            <dd className="text-right tnum">{usd(quote.balance)}</dd>
          </dl>
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-nested border border-border p-3">
            <span>
              <span className="block text-sm font-medium">Premium</span>
              <span className="block text-xs text-text-muted">{quote.premiumNote ?? "Comments from higher-quality accounts"}</span>
            </span>
            <span className="flex items-center gap-3">
              <span className="text-xs text-text-muted tnum">{usd(quote.costPremium)} vs {usd(quote.cost)}</span>
              <button
                type="button"
                role="switch"
                aria-checked={premium}
                aria-label="Premium"
                onClick={() => setPremium((v) => !v)}
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${premium ? "bg-accent" : "bg-card-raised"}`}
              >
                <span className={`absolute top-0.5 size-4 rounded-full bg-text-primary transition-all ${premium ? "left-[18px]" : "left-0.5"}`} />
              </button>
            </span>
          </label>
          {short && <p className="text-sm text-danger">The wallet has {usd(quote.balance)}; this order costs {usd(cost)}.</p>}
          {outOfRange && (
            <p className="text-sm text-danger">
              SocialFlared takes {quote.minQuantity} to {quote.maxQuantity} comments here; this set has {quote.quantity}.
            </p>
          )}
          {!quote.postUrl && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-text-muted">Post link</span>
              <input
                type="url"
                inputMode="url"
                autoFocus
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://"
                disabled={busy}
                className="w-full rounded-nested border border-border bg-card-raised px-3 py-2 text-sm outline-none placeholder:text-text-placeholder focus:border-accent"
              />
            </label>
          )}
        </div>
      )}
      {error && <p className="mt-3 rounded-nested bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
    </Modal>
  );
}
