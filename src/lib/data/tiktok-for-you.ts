import type { Fleet } from "@/lib/fleet";
import { toPlatform } from "@/lib/platform";
import { sbRest, sbRestAll } from "@/lib/data/supabase";
import { fleetHandleFilter } from "@/lib/data/top-posts";
import { countForYou, type ForYouCounts, readAiLabel, readForYou } from "@/lib/data/tiktok-for-you-rules";

/** The Overview's TikTok For You card looks back this many days by posting date. */
export const FOR_YOU_DAYS = 7;

/**
 * How many of the fleet's TikTok posts from the last week TikTok is showing
 * in For You, holding back, or labelling as AI (tiktok-for-you-rules.ts).
 * A post shows up here only after its first read, which comes the morning
 * after it goes up.
 */
export async function getForYouCounts(fleet: Fleet): Promise<ForYouCounts> {
  // The same Physical/Cloud split as All posts: Physical is the hand-posted
  // (manual) accounts.
  const physical = await sbRest<{ username: string; platform: string | null }[]>(
    "accounts?select=username,platform&delivery_mode=eq.manual&username=not.is.null",
  );
  const filter = fleetHandleFilter(
    fleet,
    physical.filter((a) => toPlatform(a.platform) === "tiktok").map((a) => a.username),
  );
  if (filter === null) return countForYou([]);

  const since = new Date(Date.now() - FOR_YOU_DAYS * 86_400_000).toISOString();
  const rows = await sbRestAll<{ nff: string | null; ai: string | null }>(
    "tt_post_performance?select=nff:raw_payload->>is_nff_or_nr,ai:raw_payload->aigc_info->>created_by_ai" +
      `&posted_at=gte.${encodeURIComponent(since)}${filter}&order=posted_at.desc,post_id.asc`,
  );
  return countForYou(rows.map((r) => ({ forYou: readForYou(r.nff), aiLabel: readAiLabel(r.ai) })));
}
