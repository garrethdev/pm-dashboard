/**
 * Real vs bought comments on each post (Comment Strategy CS-11, Garreth
 * 2026-12-21). A post's comment count from the platform includes the comments
 * we bought on SocialFlared, from the Comment Generator or the Comment
 * Strategy. This finds how many of them are ours, so a page can show the rest
 * as real.
 *
 * Bought means what is under the post: once the delivery check has read the
 * post, the comments of ours it saw there; before that (or on Facebook, which
 * it does not read), the number ordered. Her own reply is not counted: she
 * posts it herself.
 *
 * A set is matched to the post by the platform's post id, or by the link: the
 * Comment Generator keeps Instagram's shortcode id, the analytics tables keep
 * the API's media id, and both have the same link.
 */

import { sbRest } from "@/lib/data/supabase";
import type { AnalyticsPlatform } from "@/lib/platform";

export interface BoughtSet {
  platform: string;
  post_id: string | null;
  post_url: string | null;
  order_quantity: number | null;
  last_checked_at: string | null;
  comment_set_items: { kind: string; status: string }[];
}

export type BoughtLookup = Map<string, number>;

/** One key per way a post can be named: its id on the platform, and its link. */
export function postKeys(platform: string, postId: string | null, postUrl: string | null): string[] {
  const keys: string[] = [];
  if (postId) keys.push(`${platform}:id:${postId}`);
  const link = linkKey(postUrl);
  if (link) keys.push(`link:${link}`);
  return keys;
}

/** A link reduced to what names the post: Instagram's shortcode, otherwise the path. */
export function linkKey(url: string | null): string | null {
  if (!url) return null;
  const ig = url.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  if (ig) return `instagram:${ig[1]}`;
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^(www|m)\./, "")}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** How many comments of ours one set put under its post. */
export function boughtCount(set: BoughtSet): number {
  // Facebook lists only some of a post's comments but counts them all, so there every bought one counts.
  if (set.last_checked_at && set.platform !== "facebook") {
    return set.comment_set_items.filter((i) => i.kind !== "her_reply" && i.status === "delivered").length;
  }
  return set.order_quantity ?? 0;
}

export function buildLookup(sets: BoughtSet[]): BoughtLookup {
  const out: BoughtLookup = new Map();
  for (const s of sets) {
    const n = boughtCount(s);
    if (n <= 0) continue;
    for (const k of postKeys(s.platform, s.post_id, s.post_url)) out.set(k, (out.get(k) ?? 0) + n);
  }
  return out;
}

/**
 * The bought comments on one post, never more than its comment count (the
 * platform's count can lag behind the delivery check). Null when none were
 * bought.
 */
export function boughtOn(
  lookup: BoughtLookup,
  platform: AnalyticsPlatform,
  postId: string | null,
  postUrl: string | null,
  comments: number | null,
): number | null {
  const n = Math.max(0, ...postKeys(platform, postId, postUrl).map((k) => lookup.get(k) ?? 0));
  if (!n) return null;
  return comments === null ? n : Math.min(n, comments);
}

/** Every set that was bought. A few dozen rows: read whole, matched in memory. */
export async function readBoughtComments(): Promise<BoughtLookup> {
  const sets = await sbRest<BoughtSet[]>(
    "comment_sets?select=platform,post_id,post_url,order_quantity,last_checked_at,comment_set_items(kind,status)" +
      "&or=(order_status.eq.placed,status.in.(ordered,delivered))&limit=5000",
  );
  return buildLookup(sets);
}
