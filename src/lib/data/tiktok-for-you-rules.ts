/**
 * TikTok's own verdict on each post: is it shown in For You, and did TikTok
 * label it as AI-made (2026-12-11, from a tweet claiming TikTok's post data
 * says when a post is held back).
 *
 * Both markers are in the data TikTok's app returns for a post, which the
 * TikTok ingest (n8n, via ScrapeCreators) already keeps whole in
 * `tt_post_performance.raw_payload`. Nothing new is fetched for this.
 *
 *  - `is_nff_or_nr` — read as "not for feed / not recommended". TikTok does
 *    not document it. Checked against our own posts on 2026-12-11: the 236
 *    posts with it on had a median of 0 views (207 at 10 or fewer); the 2,407
 *    with it off had a median of 100.
 *  - `aigc_info.created_by_ai` — TikTok's AI-generated-content label. On its
 *    own it barely moved views (median 91 against 100), so it is shown
 *    beside the For You status rather than as a status of its own.
 *
 * Each marker is as of the post's last read, so a post can change after it.
 * A post read before the payload carried a marker has neither: it shows as
 * unknown rather than as recommended.
 */

export type ForYou = "recommended" | "held_back";

/** What PostgREST hands back for `raw_payload->>is_nff_or_nr`. */
export function readForYou(nff: string | boolean | null | undefined): ForYou | null {
  if (nff === true || nff === "true") return "held_back";
  if (nff === false || nff === "false") return "recommended";
  return null;
}

/** What PostgREST hands back for `raw_payload->aigc_info->>created_by_ai`. */
export function readAiLabel(v: string | boolean | null | undefined): boolean | null {
  if (v === true || v === "true") return true;
  if (v === false || v === "false") return false;
  return null;
}

/**
 * The All posts card's filter, and the CSV export's `status`. "all" is every
 * platform; "tiktok" is every TikTok post with a verdict, so its count is the
 * one the other three add up to (Czedrick, 2026-12-11).
 */
export type ForYouFilter = "all" | "tiktok" | ForYou | "ai_label";

export const FOR_YOU_FILTERS: ForYouFilter[] = ["all", "tiktok", "recommended", "held_back", "ai_label"];

export function isForYouFilter(v: string | null): v is ForYouFilter {
  return !!v && (FOR_YOU_FILTERS as string[]).includes(v);
}

export function matchesForYou(post: { forYou: ForYou | null; aiLabel: boolean | null }, f: ForYouFilter): boolean {
  if (f === "all") return true;
  if (f === "tiktok") return post.forYou !== null || post.aiLabel !== null;
  if (f === "ai_label") return post.aiLabel === true;
  return post.forYou === f;
}

export interface ForYouCounts {
  /** TikTok posts counted, known or not. */
  posts: number;
  recommended: number;
  heldBack: number;
  /** Overlaps the two above: an AI-labelled post is also recommended or held back. */
  aiLabel: number;
}

export function countForYou(posts: { forYou: ForYou | null; aiLabel: boolean | null }[]): ForYouCounts {
  const out: ForYouCounts = { posts: 0, recommended: 0, heldBack: 0, aiLabel: 0 };
  for (const p of posts) {
    out.posts++;
    if (p.forYou === "recommended") out.recommended++;
    if (p.forYou === "held_back") out.heldBack++;
    if (p.aiLabel) out.aiLabel++;
  }
  return out;
}
