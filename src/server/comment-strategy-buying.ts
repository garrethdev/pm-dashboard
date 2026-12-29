/**
 * Comment Strategy, group 2 "Seed the picks" (CS-05, CS-06; plan in
 * docs/COMMENT-STRATEGY-PLAN.md). Runs at the end of every 10-minute tick.
 *
 *  1. Buying turns on by itself the day the test week ends (once; after that
 *     only a person switches it, on the Comment Strategy page).
 *  2. Each post picked or added in the last 12 hours gets its comment set: the
 *     comments (10 by default, the planted story included; a setting on the
 *     page) and her reply (`comment_strategy_seed_due`), and the n8n writer is
 *     woken to write them. The written set goes on Yurie's To-do to approve.
 *     A set the writer gave up on is sent back to it, up to 3 times (2026-12-29).
 *  3. Each approved set is bought (Garreth, 2026-12-21: never blindly; the
 *     post must still be within a day of going up or being added): premium comments on the post's own
 *     link, only while this week's spend stays within the budget ($120) and the
 *     wallet holds enough. The same no-double-charge steps as the Buy button
 *     on the Comment Generator: the set is marked as being bought first, a
 *     clean refusal undoes the mark, anything unclear keeps it.
 *
 * The delivery check is the n8n one that already reads every bought set
 * (every 2 hours, ScrapeCreators); Instagram's own API does not show us the
 * comments under our posts (tried 2026-12-21: it returned none on posts with 11).
 */

import { beginCommentOrder, recordCommentOrder, wakeCommentWriter } from "@/lib/data/comment-writes";
import { OrderRefused, getBalance, getServiceQuote, orderCost, placeCommentOrder, type ServiceQuote } from "@/lib/socialflared";

export const ORDERED_BY = "comment strategy";
const PREMIUM = true;

export interface DueOrder {
  set_id: string;
  check_id: number;
  post_url: string | null;
  comments: string[] | null;
  week_spent: number | string;
  weekly_budget: number | string;
}

export interface BuyingReport {
  buyingStarted: boolean;
  setsAsked: number;
  /** Sets waiting for the writer, the retried ones included. */
  writerDue: number;
  writerWoken: boolean | null;
  ordered: { setId: string; orderId: string; cost: number }[];
  notBought: { setId: string; why: string }[];
  error?: string;
}

/** Why an approved set may not be bought now, in plain words, or null when it may. */
export function whyNotBuy(o: { cost: number; weekSpent: number; budget: number; balance: number | null; link: string | null; count: number; quote: Pick<ServiceQuote, "minQuantity" | "maxQuantity"> }): string | null {
  if (!o.link) return "Not bought: the post has no link.";
  if (o.count < o.quote.minQuantity || o.count > o.quote.maxQuantity) {
    return `Not bought: SocialFlared takes ${o.quote.minQuantity} to ${o.quote.maxQuantity} comments and this set has ${o.count}.`;
  }
  if (o.weekSpent + o.cost > o.budget + 0.005) {
    return `Not bought: this week's budget is $${o.budget.toFixed(2)} and $${o.weekSpent.toFixed(2)} is spent.`;
  }
  if (o.balance !== null && o.balance < o.cost) return `Not bought: the SocialFlared wallet has $${o.balance.toFixed(2)}, the set costs $${o.cost.toFixed(2)}.`;
  return null;
}

export interface BuyingDeps {
  rpc: <T>(fn: string, args: Record<string, unknown>) => Promise<T | null>;
  note: (setId: string, note: string | null) => Promise<void>;
  wake: () => Promise<boolean>;
  quote: () => Promise<ServiceQuote>;
  balance: () => Promise<number>;
  begin: (setId: string) => Promise<boolean>;
  place: (input: { serviceId: number; link: string; comments: string[]; premium: boolean }) => Promise<string>;
  record: typeof recordCommentOrder;
}

export const liveBuyingDeps = (rpc: BuyingDeps["rpc"], note: BuyingDeps["note"]): BuyingDeps => ({
  rpc,
  note,
  wake: wakeCommentWriter,
  quote: () => getServiceQuote("instagram"),
  balance: getBalance,
  begin: beginCommentOrder,
  place: placeCommentOrder,
  record: recordCommentOrder,
});

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

export async function runBuyingStep(deps: BuyingDeps, dry: boolean): Promise<BuyingReport> {
  const report: BuyingReport = { buyingStarted: false, setsAsked: 0, writerDue: 0, writerWoken: null, ordered: [], notBought: [] };
  if (dry) return report;
  try {
    report.buyingStarted = (await deps.rpc<boolean>("comment_strategy_start_buying", {})) === true;
    report.setsAsked = (await deps.rpc<number>("comment_strategy_seed_due", {})) ?? 0;
    report.writerDue = (await deps.rpc<number>("comment_strategy_writer_due", {})) ?? 0;
    if (report.setsAsked > 0 || report.writerDue > 0) report.writerWoken = await deps.wake();

    const due = (await deps.rpc<DueOrder[]>("comment_strategy_orders_due", {})) ?? [];
    if (!due.length) return report;
    const quote = await deps.quote();
    let balance: number | null = await deps.balance().catch(() => null);
    // Sets are bought one after another, so each sees the spend and wallet the previous one left.
    let weekSpent = Number(due[0].week_spent) || 0;
    for (const o of due) {
      const comments = (o.comments ?? []).filter(Boolean);
      const cost = orderCost(quote, PREMIUM, comments.length);
      const why = whyNotBuy({ cost, weekSpent, budget: Number(o.weekly_budget) || 0, balance, link: o.post_url, count: comments.length, quote });
      if (why) {
        report.notBought.push({ setId: o.set_id, why });
        await deps.note(o.set_id, why);
        continue;
      }
      if (!(await deps.begin(o.set_id))) continue; // bought or being bought by someone else
      try {
        const orderId = await deps.place({ serviceId: quote.serviceId, link: o.post_url as string, comments, premium: PREMIUM });
        await deps.record(o.set_id, { orderId, serviceId: quote.serviceId, premium: PREMIUM, quantity: comments.length, cost, by: ORDERED_BY });
        await deps.note(o.set_id, null);
        report.ordered.push({ setId: o.set_id, orderId, cost });
        weekSpent += cost;
        if (balance !== null) balance -= cost;
      } catch (err) {
        if (err instanceof OrderRefused) {
          await deps.record(o.set_id, { orderId: null, serviceId: quote.serviceId, premium: PREMIUM, quantity: comments.length, cost, by: ORDERED_BY }).catch(() => {});
          const why = `Not bought: ${message(err)}`;
          report.notBought.push({ setId: o.set_id, why });
          await deps.note(o.set_id, why);
        } else {
          // Unclear whether it went in: the set stays marked as being bought, so it is never ordered twice.
          // Counted as spent until someone checks, so the budget is never overshot by a hidden order.
          weekSpent += cost;
          if (balance !== null) balance -= cost;
          const why = `${message(err)} Check the SocialFlared order list; this set stays marked as being bought.`;
          report.notBought.push({ setId: o.set_id, why });
          await deps.note(o.set_id, why);
        }
      }
    }
  } catch (err) {
    report.error = message(err);
  }
  return report;
}
