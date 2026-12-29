import { describe, expect, it, vi } from "vitest";
import { OrderRefused, type ServiceQuote } from "@/lib/socialflared";
import { runBuyingStep, whyNotBuy, type BuyingDeps, type DueOrder } from "@/server/comment-strategy-buying";

const quote: ServiceQuote = { serviceId: 6488, name: "IG", perComment: 0.2, perCommentPremium: 0.399, minQuantity: 5, maxQuantity: 30, premiumNote: null, timeToFill: null };
const ten = Array.from({ length: 10 }, (_, i) => `comment ${i + 1}`);
const order = (id: string, spent = 0): DueOrder => ({ set_id: id, check_id: 1, post_url: "https://www.instagram.com/p/X/", comments: ten, week_spent: spent, weekly_budget: "56.00" });

function deps(due: DueOrder[], over: Partial<BuyingDeps> = {}) {
  const notes: [string, string | null][] = [];
  const recorded: { setId: string; orderId: string | null }[] = [];
  const d: BuyingDeps = {
    rpc: (async (fn: string) => (fn === "comment_strategy_orders_due" ? due : fn === "comment_strategy_seed_due" ? 0 : false)) as BuyingDeps["rpc"],
    note: async (id, n) => void notes.push([id, n]),
    wake: async () => true,
    quote: async () => quote,
    balance: async () => 100,
    begin: async () => true,
    place: async () => "ord-1",
    record: async (setId, o) => void recorded.push({ setId, orderId: o.orderId }),
    ...over,
  };
  return { d, notes, recorded };
}

describe("whyNotBuy", () => {
  const base = { cost: 3.99, weekSpent: 0, budget: 56, balance: 50, link: "x", count: 10, quote };
  it("allows a set within budget and wallet", () => expect(whyNotBuy(base)).toBeNull());
  it("stops at the weekly budget", () => expect(whyNotBuy({ ...base, weekSpent: 53 })).toMatch(/budget is \$56\.00 and \$53\.00 is spent/));
  it("stops when the wallet is short", () => expect(whyNotBuy({ ...base, balance: 2 })).toMatch(/wallet has \$2\.00/));
  it("allows exactly the budget", () => expect(whyNotBuy({ ...base, weekSpent: 52.01 })).toBeNull());
});

describe("runBuyingStep", () => {
  it("does nothing on a dry run", async () => {
    const rpc = vi.fn();
    const { d } = deps([], { rpc });
    await runBuyingStep(d, true);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("buys premium, 10 comments, and counts each order against the week", async () => {
    const place = vi.fn(async () => "ord-1");
    const { d, recorded } = deps([order("a", 48), order("b", 48), order("c", 48)], { place });
    const r = await runBuyingStep(d, false);
    // 48 + 3.99 = 51.99; + 3.99 = 55.98; a third would be 59.97, over $56.
    expect(r.ordered.map((o) => o.setId)).toEqual(["a", "b"]);
    expect(r.notBought[0]).toMatchObject({ setId: "c" });
    expect(place).toHaveBeenCalledWith(expect.objectContaining({ premium: true, comments: ten, serviceId: 6488 }));
    expect(recorded).toEqual([{ setId: "a", orderId: "ord-1" }, { setId: "b", orderId: "ord-1" }]);
  });

  it("undoes the mark when SocialFlared refuses, and keeps it when the answer is unclear", async () => {
    const refused = deps([order("a")], { place: async () => { throw new OrderRefused("SocialFlared refused the order: bad link"); } });
    const r1 = await runBuyingStep(refused.d, false);
    expect(refused.recorded).toEqual([{ setId: "a", orderId: null }]);
    expect(r1.notBought[0].why).toMatch(/bad link/);

    const unclear = deps([order("a", 50), order("b", 50)], { place: async () => { throw new Error("timeout"); } });
    const r2 = await runBuyingStep(unclear.d, false);
    expect(unclear.recorded).toEqual([]);
    expect(r2.notBought[0].why).toMatch(/stays marked as being bought/);
    // The unclear one is counted as spent: 50 + 3.99 leaves no room for b.
    expect(r2.notBought[1].why).toMatch(/budget/);
  });

  it("wakes the writer when sets were asked for", async () => {
    const wake = vi.fn(async () => true);
    const rpc = (async (fn: string) => (fn === "comment_strategy_seed_due" ? 2 : fn === "comment_strategy_orders_due" ? [] : false)) as BuyingDeps["rpc"];
    const r = await runBuyingStep(deps([], { rpc, wake }).d, false);
    expect(r.setsAsked).toBe(2);
    expect(wake).toHaveBeenCalledOnce();
  });

  it("wakes the writer for a set sent back to it", async () => {
    const wake = vi.fn(async () => true);
    const rpc = (async (fn: string) => (fn === "comment_strategy_writer_due" ? 1 : fn === "comment_strategy_orders_due" ? [] : fn === "comment_strategy_seed_due" ? 0 : false)) as BuyingDeps["rpc"];
    const r = await runBuyingStep(deps([], { rpc, wake }).d, false);
    expect(r.writerDue).toBe(1);
    expect(wake).toHaveBeenCalledOnce();
  });

  it("reports a database error instead of throwing", async () => {
    const rpc = (async () => { throw new Error("supabase RPC HTTP 404 on comment_strategy_start_buying"); }) as BuyingDeps["rpc"];
    const r = await runBuyingStep(deps([], { rpc }).d, false);
    expect(r.error).toMatch(/404/);
  });
});
