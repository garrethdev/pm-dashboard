import { boughtOn, readBoughtComments, type BoughtLookup } from "@/lib/data/bought-comments";
import type { Fleet } from "@/lib/fleet";
import { type AnalyticsPlatform, toPlatform } from "@/lib/platform";
import { sbRest, sbRestAll } from "@/lib/data/supabase";
import { fleetHandleFilter } from "@/lib/data/top-posts";
import { type AllPostRow, type AllPostsPlatform, parseRange } from "@/lib/data/all-posts-rules";
import { readAiLabel, readForYou } from "@/lib/data/tiktok-for-you-rules";

/**
 * Every post from every account, posted between two New York dates, with its
 * numbers as of the last ingest (the Analytics page's "All posts" card and its
 * CSV export, Garreth 2026-12-09, for Yurie).
 *
 * The date range picks posts by the day they went up. The numbers are each
 * post's lifetime totals today, not what it gained inside the range — the
 * perf tables keep one running total per post.
 *
 * The caption is the whole caption. The perf tables only keep the first 200
 * characters (`caption_snippet`), so it is read, in order, from what the
 * platform reported (TikTok's `desc`, Instagram's `caption` in raw_payload),
 * then from the content row the post was made from (`unified_posts`, joined on
 * carousel_id), and only then the snippet. The content type comes from the
 * same join; a post with no carousel_id has none.
 */

// ---------------------------------------------------------------- reading

interface RawPerf {
  account: string;
  post_id: string;
  post_url: string | null;
  posted_at: string;
  format: string | null;
  caption_snippet: string | null;
  carousel_id: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  total_engagement: number | null;
  ingested_at: string | null;
  raw_caption?: string | null;
  nff?: string | null;
  ai?: string | null;
}

const TABLE: Record<AnalyticsPlatform, string> = {
  tiktok: "tt_post_performance",
  instagram: "post_performance",
  facebook: "fb_post_performance",
};

/**
 * What is read out of each platform's own payload: the caption (Facebook's
 * carries none) and, on TikTok, its For You and AI-label markers
 * (tiktok-for-you-rules.ts). Only these fields cross the wire, not the payload.
 */
const RAW_FIELDS: Record<AnalyticsPlatform, string> = {
  tiktok: ",raw_caption:raw_payload->>desc,nff:raw_payload->>is_nff_or_nr,ai:raw_payload->aigc_info->>created_by_ai",
  instagram: ",raw_caption:raw_payload->>caption",
  facebook: "",
};

const COLS =
  "account,post_id,post_url,posted_at,format,caption_snippet,carousel_id,views,likes,comments,shares,saves,total_engagement,ingested_at";

async function readPlatform(
  platform: AnalyticsPlatform,
  fromIso: string,
  toIso: string,
  fleetFilter: string,
): Promise<(RawPerf & { platform: AnalyticsPlatform })[]> {
  const rows = await sbRestAll<RawPerf>(
    `${TABLE[platform]}?select=${COLS}${RAW_FIELDS[platform]}` +
      `&posted_at=gte.${encodeURIComponent(fromIso)}&posted_at=lt.${encodeURIComponent(toIso)}${fleetFilter}` +
      `&order=posted_at.desc,post_id.asc`,
  );
  return rows.map((r) => ({ ...r, platform }));
}

/** content_id → content type and full caption, a few requests at a time. */
async function readContent(ids: string[]): Promise<Map<string, { contentType: string; caption: string | null }>> {
  const out = new Map<string, { contentType: string; caption: string | null }>();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 120) chunks.push(ids.slice(i, i + 120));
  for (let i = 0; i < chunks.length; i += 4) {
    const pages = await Promise.all(
      chunks.slice(i, i + 4).map((chunk) => {
        const quoted = chunk.map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",");
        return sbRest<{ content_id: string; content_type: string; caption: string | null }[]>(
          `unified_posts?select=content_id,content_type,caption&content_id=in.(${encodeURIComponent(quoted)})`,
        );
      }),
    );
    for (const r of pages.flat()) out.set(r.content_id, { contentType: r.content_type, caption: r.caption });
  }
  return out;
}

async function readLabels(): Promise<Map<string, string>> {
  const rows = await sbRest<{ content_type: string; display_name: string | null }[]>(
    "content_type_registry?select=content_type,display_name",
  );
  return new Map(rows.map((r) => [r.content_type, r.display_name ?? r.content_type]));
}

const blank = (s: string | null | undefined) => (s && s.trim() ? s : null);

export async function getAllPosts(
  from: string,
  to: string,
  platform: AllPostsPlatform,
  fleet: Fleet,
): Promise<AllPostRow[]> {
  const range = parseRange(from, to);
  if (!range.ok) throw new Error(range.error);

  // Labels and names do not depend on the posts, so they are read alongside.
  // Without them a post shows its content type's key instead of its name.
  const labelsP = readLabels().catch(() => new Map<string, string>());
  // Bought comments (CS-11): a page without them still shows every count.
  const boughtP = readBoughtComments().catch((): BoughtLookup => new Map());
  const [physical, fbNames] = await Promise.all([
    sbRest<{ username: string; platform: string | null }[]>(
      "accounts?select=username,platform&delivery_mode=eq.manual&username=not.is.null",
    ),
    // A Facebook account is kept as its page number, so it is named by its
    // display name instead, as on the Accounts page and Account performance.
    sbRest<{ username: string; display_name: string | null }[]>(
      "accounts?select=username,display_name&platform=eq.facebook&display_name=not.is.null",
    ).catch((): { username: string; display_name: string | null }[] => []),
  ]);
  const fbName = new Map(fbNames.map((a) => [a.username, a.display_name]));
  const wanted: AnalyticsPlatform[] = platform === "all" ? ["tiktok", "instagram", "facebook"] : [platform];
  const perf = (
    await Promise.all(
      wanted.map((p) => {
        const filter = fleetHandleFilter(
          fleet,
          physical.filter((a) => toPlatform(a.platform) === p).map((a) => a.username),
        );
        return filter === null ? Promise.resolve([]) : readPlatform(p, range.fromIso, range.toIso, filter);
      }),
    )
  ).flat();

  const ids = [...new Set(perf.map((r) => r.carousel_id).filter((id): id is string => !!id))];
  const [content, labels, bought] = await Promise.all([
    ids.length ? readContent(ids) : Promise.resolve(new Map<string, { contentType: string; caption: string | null }>()),
    labelsP,
    boughtP,
  ]);

  return perf
    .map((r): AllPostRow => {
      const made = r.carousel_id ? content.get(r.carousel_id) : undefined;
      return {
        platform: r.platform,
        account: (r.platform === "facebook" ? fbName.get(r.account) : null) || r.account,
        postId: r.post_id,
        postUrl: r.post_url,
        postedAt: r.posted_at,
        format: r.format,
        contentType: made ? (labels.get(made.contentType) ?? made.contentType) : null,
        caption: blank(r.raw_caption) ?? blank(made?.caption) ?? blank(r.caption_snippet),
        views: r.views,
        likes: r.likes,
        comments: r.comments,
        boughtComments: boughtOn(bought, r.platform, r.post_id, r.post_url, r.comments),
        shares: r.shares,
        saves: r.saves,
        engagement: r.total_engagement,
        measuredAt: r.ingested_at,
        forYou: r.platform === "tiktok" ? readForYou(r.nff) : null,
        aiLabel: r.platform === "tiktok" ? readAiLabel(r.ai) : null,
      };
    })
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}
