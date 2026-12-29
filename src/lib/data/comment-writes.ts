/**
 * Comment Generator writes (2026-12-01): queue sets, wake the n8n writer,
 * regenerate, cancel, discard, and the two steps of an order. Kept apart from
 * the reads in `comments.ts` so the read-only MCP server never reaches them.
 */

import type { CommentTarget } from "@/lib/data/comment-week";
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
 * an add when the week already has its posts ('week_full'), or a post not
 * checked yet ('not_checked').
 */
export async function setCommentStrategyPick(id: number, pick: boolean, by: string): Promise<"ok" | "week_full" | "not_checked"> {
  return ((await rpcWrite<string>("comment_strategy_set_pick", { p_id: id, p_pick: pick, p_by: by })) ?? "not_checked") as "ok" | "week_full" | "not_checked";
}

/** Comment Strategy: a post from Winning now is added (2026-12-29). 'already' = it has comments, or is no longer listed. */
export async function addCommentStrategyWinner(id: number, by: string): Promise<"ok" | "already" | "buying_off" | "week_full"> {
  return ((await rpcWrite<string>("comment_strategy_add_winner", { p_id: id, p_by: by })) ?? "already") as "ok" | "already" | "buying_off" | "week_full";
}

/**
 * Asks for the comments of posts just added by hand and wakes the writer, so
 * they are not left waiting for the next 10-minute tick. The tick does the
 * same, so a failure here only costs those minutes.
 */
export async function seedPicksNow(): Promise<void> {
  try {
    if (((await rpcWrite<number>("comment_strategy_seed_due", {})) ?? 0) > 0) await wakeCommentWriter();
  } catch {
    // The tick asks again.
  }
}

/**
 * A Comment Generator set approved, or its approval taken back (2026-12-29):
 * nothing is bought before it is approved. A picked post's set is decided on
 * the To-do instead (decideCommentSet). Writing it again also takes the
 * approval back. False when the set is not in a state for that.
 */
export async function approveGeneratedSet(setId: string, approve: boolean, by: string): Promise<boolean> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const now = new Date().toISOString();
  const from = approve ? "drafted" : "approved";
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/comment_sets?id=eq.${setId}&status=eq.${from}&order_status=is.null&strategy_check_id=is.null&select=id`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      status: approve ? "approved" : "drafted",
      approved_at: approve ? now : null,
      approved_by: approve ? by : null,
      decided_at: approve ? now : null,
      decided_by: approve ? by : null,
      updated_at: now,
    }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase HTTP ${res.status} saving the approval`);
  return ((await res.json()) as unknown[]).length === 1;
}

/** Comment Strategy (CS-08): her reply to the planted comment ticked on the To-do. False when there is no reply to tick. */
export async function markCommentReply(setId: string, status: "todo" | "done" | "skipped", by: string): Promise<boolean> {
  return (await rpcWrite<boolean>("comment_strategy_reply_mark", { p_set: setId, p_status: status, p_by: by })) === true;
}

/**
 * Comment Strategy CS-10: the video answering a planted comment, ticked on the
 * To-do. posted marks the made post Posted on the account; skipped hands it
 * back to the normal pool; made undoes either. False when the reply is not in
 * a state for that.
 */
export async function markCommentReplyVideo(id: number, status: "made" | "posted" | "skipped", by: string): Promise<boolean> {
  return (await rpcWrite<boolean>("comment_reply_mark", { p_reply: id, p_status: status, p_by: by })) === true;
}

/**
 * Comment Strategy (CS-06): the off switch for buying. Turning it on by hand
 * also counts as buying having started, so the tick never turns it on again
 * after someone turned it off.
 */
export async function setCommentStrategyBuying(on: boolean, by: string): Promise<void> {
  const now = new Date().toISOString();
  await patchStrategySettings("id=not.is.null", { buying_on: on, updated_at: now, updated_by: by });
  if (on) await patchStrategySettings("buying_started_at=is.null", { buying_started_at: now });
}

/** The one row of Comment Strategy settings, changed through PostgREST. */
async function patchStrategySettings(filter: string, body: Record<string, unknown>): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/comment_strategy_settings?${filter}`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase HTTP ${res.status} saving the Comment Strategy settings`);
}

/**
 * Comment Strategy: Yurie's yes or no on a picked post's comments, from the
 * To-do (Garreth, 2026-12-21). Nothing is bought until a set is approved.
 * Undo puts it back to waiting, only while nothing was ordered. False when the
 * set is not in a state for that action.
 */
export async function decideCommentSet(setId: string, action: "approve" | "skip" | "undo", by: string): Promise<boolean> {
  return (await rpcWrite<boolean>("comment_strategy_approve", { p_set: setId, p_action: action, p_by: by })) === true;
}

/** Comment Strategy: how many comments each picked post gets, the planted story included. Applies to sets asked for from now on. */
export async function setCommentsPerPost(n: number, by: string): Promise<void> {
  await patchStrategySettings("id=not.is.null", { comments_per_post: n, updated_at: new Date().toISOString(), updated_by: by });
}

/** Comment Strategy: the weekly target, which is also the most posts picked and dollars spent in a week (2026-12-29). */
export async function setCommentTarget(t: CommentTarget, by: string): Promise<void> {
  await patchStrategySettings("id=not.is.null", { max_picks_per_week: t.posts, weekly_budget_usd: t.budget, updated_at: new Date().toISOString(), updated_by: by });
}
