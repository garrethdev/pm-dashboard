import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getCommentSet, isUuid, linkPlatform, orderableComments } from "@/lib/data/comments";
import { beginCommentOrder, recordCommentOrder, saveCommentSetLink } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";
import { OrderRefused, getBalance, getServiceQuote, orderCost, placeCommentOrder } from "@/lib/socialflared";

/**
 * Buying a comment set on SocialFlared (asked for in a session on 2026-12-01,
 * with Garreth's agreement). Only an approved set is bought (2026-12-29).
 *
 * GET  /api/comments/order?setId=… — what the buy window shows: the service,
 *      the number of comments, the price with and without Premium, the wallet.
 * POST /api/comments/order — `{ setId, premium, postUrl? }` places the order.
 *      A set made before its post went out has no link: the buy window asks
 *      for it (2026-12-02), it must be a link on the set's own platform, and
 *      it is saved on the set.
 *
 * The set is marked "placing" before SocialFlared is called, so a second click
 * or a second person cannot order the same comments twice. A clean refusal
 * from SocialFlared undoes the mark; anything unclear (a timeout, a 5xx) keeps
 * it, because the order may have gone in, and says so.
 */

export async function GET(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const setId = new URL(req.url).searchParams.get("setId");
  if (!isUuid(setId)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  try {
    const set = await getCommentSet(setId);
    if (!set) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
    const quantity = orderableComments(set).length;
    const [quote, balance] = await Promise.all([getServiceQuote(set.platform), getBalance()]);
    return NextResponse.json({
      platform: set.platform,
      postUrl: set.postUrl,
      quantity,
      service: quote.name,
      premiumNote: quote.premiumNote,
      minQuantity: quote.minQuantity,
      maxQuantity: quote.maxQuantity,
      cost: orderCost(quote, false, quantity),
      costPremium: orderCost(quote, true, quantity),
      balance,
      ordered: set.orderStatus !== null,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "SocialFlared could not be reached" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { setId?: unknown; premium?: unknown; postUrl?: unknown } | null;
  const setId = body?.setId;
  if (!isUuid(setId)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  const premium = body?.premium === true;

  let by: string;
  try {
    by = await actingUserEmail();
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const set = await getCommentSet(setId).catch(() => null);
  if (!set) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  if (set.status !== "approved" && set.orderStatus === null) {
    return NextResponse.json({ error: "Approve these comments first." }, { status: 409 });
  }
  const typed = typeof body?.postUrl === "string" ? body.postUrl.trim() : "";
  const link = set.postUrl ?? (typed || null);
  if (!link) return NextResponse.json({ error: "Add the post's link to buy its comments." }, { status: 400 });
  if (!set.postUrl && linkPlatform(link) !== set.platform) {
    const name = set.platform === "tiktok" ? "a TikTok" : set.platform === "facebook" ? "a Facebook" : "an Instagram";
    return NextResponse.json({ error: `That is not ${name} post link.` }, { status: 400 });
  }
  const comments = orderableComments(set);

  let quote;
  try {
    quote = await getServiceQuote(set.platform);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "SocialFlared could not be reached" }, { status: 502 });
  }
  if (comments.length < quote.minQuantity || comments.length > quote.maxQuantity) {
    return NextResponse.json(
      { error: `SocialFlared takes ${quote.minQuantity} to ${quote.maxQuantity} comments on this platform; this set has ${comments.length}.` },
      { status: 400 },
    );
  }
  const cost = orderCost(quote, premium, comments.length);

  if (!(await beginCommentOrder(setId).catch(() => false))) {
    return NextResponse.json({ error: "These comments are already bought, being bought, or not written yet." }, { status: 409 });
  }

  let orderId: string;
  try {
    orderId = await placeCommentOrder({ serviceId: quote.serviceId, link, comments, premium });
  } catch (err) {
    const message = err instanceof Error ? err.message : "SocialFlared could not be reached";
    if (err instanceof OrderRefused) {
      await recordCommentOrder(setId, { orderId: null, serviceId: quote.serviceId, premium, quantity: comments.length, cost, by }).catch(() => {});
      return NextResponse.json({ error: message }, { status: 400 });
    }
    // Unclear whether it went in: the set stays marked as being bought so nobody orders it twice.
    await auditLog({ userEmail: by, action: "comments_order_unclear", target: `set ${setId}`, newValue: { message, premium, cost } });
    return NextResponse.json(
      { error: `${message} Check the SocialFlared order list before anything else; this set stays marked as being bought.` },
      { status: 502 },
    );
  }

  // A typed link is kept with the set, so the delivery check can find the comments.
  if (!set.postUrl) await saveCommentSetLink(setId, link).catch(() => {});
  try {
    await recordCommentOrder(setId, { orderId, serviceId: quote.serviceId, premium, quantity: comments.length, cost, by });
  } catch {
    // The order is placed; only our record of it failed. Say so with the id rather than pretending it failed.
    await auditLog({ userEmail: by, action: "comments_order_unrecorded", target: `set ${setId}`, newValue: { orderId, premium, cost } });
    return NextResponse.json({ ok: true, orderId, cost, warning: "Ordered, but the dashboard could not save it." });
  }
  await auditLog({ userEmail: by, action: "comments_order", target: `set ${setId}`, newValue: { orderId, premium, cost, quantity: comments.length } });
  return NextResponse.json({ ok: true, orderId, cost });
}
