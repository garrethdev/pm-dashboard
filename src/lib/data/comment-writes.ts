/**
 * Comment Generator writes (2026-12-01): queue sets, wake the n8n writer,
 * regenerate, cancel, discard, and the two steps of an order. Kept apart from
 * the reads in `comments.ts` so the read-only MCP server never reaches them.
 */

import type { PickedPost } from "@/lib/data/comments";

/**
 * A write through a Postgres function. sbRpc expects a JSON reply, and a
 * function that returns nothing answers 204 with no body, so writes go here.
 * Longer timeout than reads: a write must not be cut off half-way.
 */
async function rpcWrite<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase RPC HTTP ${res.status} on ${fn}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

/** Queues a set for each post under one new batch and returns the batch id. */
export async function requestCommentSets(posts: PickedPost[], by: string): Promise<string> {
  const batch = await rpcWrite<string>("comment_sets_request", {
    p_by: by,
    p_posts: posts.map((p) => ({
      platform: p.platform,
      post_id: p.postId,
      post_url: p.postUrl,
      account_handle: p.account,
      geelark_profile: p.geelarkProfile,
      content_type: p.contentType,
      content_id: p.contentId,
      posted_at: p.postedAt,
      count: p.count,
    })),
  });
  if (!batch) throw new Error("The batch was not created");
  return batch;
}

/** Queues whole sets again, or, for one set, only the given comment positions. Returns how many were queued. */
export async function regenerateCommentSets(setIds: string[], positions: number[] | null): Promise<number> {
  return (await rpcWrite<number>("comment_sets_regenerate", { p_sets: setIds, p_positions: positions && positions.length ? positions : null })) ?? 0;
}

/**
 * Wakes the n8n writer. It answers at once and writes in the background; the
 * batch page watches the sets change. A wake that fails is not fatal: the sets
 * stay queued and the next press (or Regenerate) wakes it again, so the caller
 * only reports it.
 */
export async function wakeCommentWriter(): Promise<boolean> {
  const url = process.env.N8N_COMMENT_WRITER_URL;
  if (!url) return false;
  try {
    const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(10_000), cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Stops a set that is still being written. One that had comments before (a
 * regenerate) goes back to them ("kept"); a new one is removed ("removed").
 * Null when it was no longer being written.
 */
export async function cancelCommentSet(setId: string): Promise<"kept" | "removed" | null> {
  return rpcWrite<"kept" | "removed">("comment_set_cancel", { p_set: setId });
}

/** Removes a written set that was not bought. False when it was bought or is being written. */
export async function discardCommentSet(setId: string): Promise<boolean> {
  return (await rpcWrite<boolean>("comment_set_discard", { p_set: setId })) === true;
}

/** Marks a set as being ordered; false when it is already ordered or not written. */
export async function beginCommentOrder(setId: string): Promise<boolean> {
  return (await rpcWrite<boolean>("comment_set_order_begin", { p_set: setId })) === true;
}

/** Saves a placed order, or, with no order id, undoes beginCommentOrder. */
export async function recordCommentOrder(
  setId: string,
  order: { orderId: string | null; serviceId: number; premium: boolean; quantity: number; cost: number; by: string },
): Promise<void> {
  await rpcWrite<null>("comment_set_order_record", {
    p_set: setId,
    p_order_id: order.orderId,
    p_service: order.serviceId,
    p_premium: order.premium,
    p_quantity: order.quantity,
    p_cost: order.cost,
    p_by: order.by,
  });
}

/**
 * Saves the post link a person typed in the Buy window (2026-12-02), so the
 * delivery check can find the comments and the set shows its post. Only fills
 * an empty link; one already known is never overwritten.
 */
export async function saveCommentSetLink(setId: string, postUrl: string): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/comment_sets?id=eq.${setId}&post_url=is.null`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ post_url: postUrl, updated_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase HTTP ${res.status} saving the post link`);
}

/**
 * Comment Strategy (CS-03): Yurie adds or removes a pick. The database refuses
 * an add when that day already has its picks ('day_full'), or a post not
 * checked yet ('not_checked').
 */
export async function setCommentStrategyPick(id: number, pick: boolean, by: string): Promise<"ok" | "day_full" | "not_checked"> {
  return ((await rpcWrite<string>("comment_strategy_set_pick", { p_id: id, p_pick: pick, p_by: by })) ?? "not_checked") as "ok" | "day_full" | "not_checked";
}
