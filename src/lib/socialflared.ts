/**
 * SocialFlared, where the Comment Generator buys its custom comments (asked for
 * in a session on 2026-12-01, with Garreth's agreement to order from the
 * dashboard instead of by hand).
 *
 * One service per platform. TikTok uses the female-accounts service, as the
 * first test order did (2026-11-26). "Premium" is the same service with
 * `premium: true`: a higher rate, and on Instagram comments from US/EU accounts.
 *
 * The key lives in SOCIALFLARED_API_KEY and is only ever used server-side.
 * Rates come from SocialFlared's public service list, so the price shown before
 * an order is the price it charges; the list is read fresh each time a buy
 * window opens.
 */

import type { CommentPlatform } from "@/lib/data/comments";

const BASE = "https://api.socialflared.com";

export const SERVICE_ID: Record<CommentPlatform, number> = {
  instagram: 6488,
  tiktok: 8197,
  facebook: 9635,
};

export interface ServiceQuote {
  serviceId: number;
  name: string;
  /** Dollars per comment. */
  perComment: number;
  perCommentPremium: number;
  minQuantity: number;
  maxQuantity: number;
  premiumNote: string | null;
  timeToFill: string | null;
}

interface RawService {
  id: number;
  name: string;
  rate: number;
  rateDenomination: number;
  minQuantity: number;
  maxQuantity: number;
  timeToFill?: string;
  premium?: { rate: number; description?: string; minQuantity?: number; maxQuantity?: number; timeToFill?: string } | null;
}

function key(): string {
  const k = process.env.SOCIALFLARED_API_KEY;
  if (!k) throw new Error("SOCIALFLARED_API_KEY is not set, so comments cannot be bought from this dashboard.");
  return k;
}

/** The service and its prices for one platform, from SocialFlared's own list. */
export async function getServiceQuote(platform: CommentPlatform): Promise<ServiceQuote> {
  const res = await fetch(`${BASE}/partner/services/engagement`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`SocialFlared did not send its prices (HTTP ${res.status}).`);
  const list = (await res.json()) as RawService[];
  const s = list.find((x) => x.id === SERVICE_ID[platform]);
  if (!s) throw new Error("SocialFlared no longer lists the comment service for this platform.");
  const per = (rate: number) => rate / (s.rateDenomination || 1);
  return {
    serviceId: s.id,
    name: s.name,
    perComment: per(s.rate),
    perCommentPremium: per(s.premium?.rate ?? s.rate),
    minQuantity: s.minQuantity,
    maxQuantity: s.maxQuantity,
    premiumNote: s.premium?.description ?? null,
    timeToFill: s.timeToFill ?? null,
  };
}

/** Dollars left in the SocialFlared wallet. */
export async function getBalance(): Promise<number> {
  const res = await fetch(`${BASE}/partner/balance`, {
    headers: { Authorization: `Bearer ${key()}` },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`SocialFlared did not send the wallet balance (HTTP ${res.status}).`);
  const body = (await res.json()) as { balance?: number };
  return Number(body.balance ?? 0);
}

/** Cost in dollars, rounded to the cent as SocialFlared charges it. */
export function orderCost(quote: ServiceQuote, premium: boolean, quantity: number): number {
  return Math.round((premium ? quote.perCommentPremium : quote.perComment) * quantity * 100) / 100;
}

/** SocialFlared answered and said no: nothing was charged, so the set can be bought again. */
export class OrderRefused extends Error {}

/**
 * Places one custom-comments order. Returns the order id ("unknown" when
 * SocialFlared took it but sent none). Throws OrderRefused with SocialFlared's
 * own message when it says no; any other error (a timeout, a dropped
 * connection) means the order may or may not have gone in.
 *
 * Never retried here: on a timeout or a 500 the order may still have gone in,
 * and a second call could charge twice (seen with the first test orders). The
 * caller checks the wallet or the order list instead.
 */
export async function placeCommentOrder(input: {
  serviceId: number;
  link: string;
  comments: string[];
  premium: boolean;
}): Promise<string> {
  const res = await fetch(`${BASE}/partner/orders/engagement`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      serviceId: input.serviceId,
      link: input.link,
      comments: input.comments.map((c) => c.replace(/\s*\n+\s*/g, " ").trim()).join("\n"),
      premium: input.premium,
    }),
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; orderId?: string; message?: string };
  if (!res.ok) {
    // A 5xx may still have placed it; only a 4xx is a clean no.
    if (res.status >= 500) throw new Error(`SocialFlared had an error (HTTP ${res.status}); the order may have gone in.`);
    throw new OrderRefused(body.message ? `SocialFlared refused the order: ${body.message}` : `SocialFlared refused the order (HTTP ${res.status}).`);
  }
  return body.id ?? body.orderId ?? "unknown";
}
