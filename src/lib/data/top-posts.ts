import type { Fleet } from "@/lib/fleet";
import { type Platform, toPlatform } from "@/lib/platform";
import { sbRest } from "@/lib/data/supabase";

/**
 * Top Posts (handover 2026-09-01): combined IG + TikTok (+ Facebook since
 * PF-24, 2026-10-07), top 5 by views.
 * Thumbnails resolved via oEmbed and cached in post_thumbnails (raw_payload
 * cover URLs expire, so never render those directly).
 */
export interface TopPost {
  platform: Platform;
  account: string;
  /** A Facebook account's name (accounts.display_name); null elsewhere. */
  displayName: string | null;
  postId: string;
  postUrl: string;
  views: number | null;
  engagement: number | null;
  postedAt: string;
  caption: string | null;
  thumbnailUrl: string | null;
}

interface RawPost {
  platform: string;
  account: string;
  post_id: string;
  post_url: string;
  views: number | null;
  total_engagement: number | null;
  posted_at: string;
  caption_snippet: string | null;
}

const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY!;

export type TopRange = "week" | "month" | "all";

const RANGE_DAYS: Record<TopRange, number | null> = { week: 7, month: 30, all: null };

export type TopPlatform = "all" | Platform;

/**
 * PostgREST filter that limits a views table to one fleet (PF-17).
 *
 * An account's data follows the account (Garreth, 2026-09-18): Physical is the
 * posts of accounts that are on real phones today, matched on handle AND
 * platform; Cloud is everything else, including posts whose handle matches no
 * account, so the two fleets always add up to the whole. Returns null when the
 * fleet can have no rows at all, so the table is not read.
 */
export function fleetHandleFilter(
  fleet: Fleet,
  physicalHandles: string[],
): string | null {
  // Quoted, because a handle may hold a dot or a comma-unsafe character.
  const list = physicalHandles.map((h) => `"${h.replace(/"/g, "")}"`).join(",");
  if (fleet === "physical") return physicalHandles.length ? `&account=in.(${list})` : null;
  return physicalHandles.length ? `&account=not.in.(${list})` : "";
}

async function topRows(range: TopRange, platform: TopPlatform, fleet: Fleet): Promise<RawPost[]> {
  // PostgREST can't UNION, so pull each table's top rows and merge in JS.
  const cols = "account,post_id,post_url,views,total_engagement,posted_at,caption_snippet";

  // Filter on posted_at, NOT week_of: week_of is the ingest-batch date and its
  // values land 1-2 days apart, so "latest week_of" was really "latest batch".
  const days = RANGE_DAYS[range];
  const filter = days
    ? `&posted_at=gte.${new Date(Date.now() - days * 86_400_000).toISOString()}`
    : "";

  // Skip the table for a platform that was filtered out rather than fetching
  // and discarding it — each side is a separate round trip.
  const wantTt = platform === "all" || platform === "tiktok";
  const wantIg = platform === "all" || platform === "instagram";
  const wantFb = platform === "all" || platform === "facebook";

  const physical = await sbRest<{ username: string; platform: string | null }[]>(
    "accounts?select=username,platform&delivery_mode=eq.manual&username=not.is.null",
  );
  const handlesOn = (p: Platform) =>
    physical.filter((a) => toPlatform(a.platform) === p).map((a) => a.username);
  const ttFleet = fleetHandleFilter(fleet, handlesOn("tiktok"));
  const igFleet = fleetHandleFilter(fleet, handlesOn("instagram"));
  const fbFleet = fleetHandleFilter(fleet, handlesOn("facebook"));

  const [tt, ig, fb] = await Promise.all([
    wantTt && ttFleet !== null
      ? sbRest<Omit<RawPost, "platform">[]>(
          `tt_post_performance?select=${cols}${filter}${ttFleet}&order=views.desc.nullslast&limit=5`,
        )
      : Promise.resolve([]),
    wantIg && igFleet !== null
      ? sbRest<Omit<RawPost, "platform">[]>(
          `post_performance?select=${cols}${filter}${igFleet}&order=views.desc.nullslast&limit=5`,
        )
      : Promise.resolve([]),
    wantFb && fbFleet !== null
      ? sbRest<Omit<RawPost, "platform">[]>(
          // Photo posts have no views and cannot rank on them.
          `fb_post_performance?select=${cols}${filter}${fbFleet}&views=not.is.null&order=views.desc&limit=5`,
        )
      : Promise.resolve([]),
  ]);

  return [
    ...tt.map((r) => ({ ...r, platform: "tiktok" })),
    ...ig.map((r) => ({ ...r, platform: "instagram" })),
    ...fb.map((r) => ({ ...r, platform: "facebook" })),
  ]
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 5);
}

// Thumbnails come from expiring CDN URLs, so re-resolve anything older than this.
const THUMB_TTL_MS = 3 * 86_400_000;

/** Recursively find the first string value for any of the given keys. */
function deepFind(obj: unknown, keys: string[], depth = 0): string | null {
  if (depth > 6 || obj === null || typeof obj !== "object") return null;
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const r = deepFind(v, keys, depth + 1);
      if (r) return r;
    }
    return null;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (keys.includes(k) && typeof v === "string" && v.startsWith("http")) return v;
    const r = deepFind(v, keys, depth + 1);
    if (r) return r;
  }
  return null;
}

async function resolveViaTikTok(postUrl: string): Promise<string | null> {
  try {
    const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(postUrl)}`, {
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { thumbnail_url?: string };
    return body.thumbnail_url ?? null;
  } catch {
    return null;
  }
}

async function resolveViaScrapeCreators(postUrl: string): Promise<string | null> {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(
      `https://api.scrapecreators.com/v1/instagram/post?url=${encodeURIComponent(postUrl)}`,
      { headers: { "x-api-key": key }, signal: AbortSignal.timeout(12_000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const body = await res.json();
    return deepFind(body.data ?? body, ["display_url", "thumbnail_src", "thumbnail_url"]);
  } catch {
    return null;
  }
}

/** A Facebook reel's cover, one ScrapeCreators credit, cached like the rest. */
async function resolveViaScrapeCreatorsFacebook(postUrl: string): Promise<string | null> {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(
      `https://api.scrapecreators.com/v1/facebook/post?url=${encodeURIComponent(postUrl)}`,
      { headers: { "x-api-key": key }, signal: AbortSignal.timeout(12_000), cache: "no-store" },
    );
    if (!res.ok) return null;
    return deepFind(await res.json(), ["thumbnail", "thumbnail_url", "image_url"]);
  } catch {
    return null;
  }
}

/**
 * Resolve a thumbnail for one post, cached in post_thumbnails (with TTL).
 *
 * Exported so the per-account analytics reuses this cache rather than standing
 * up a second resolver — the CDN URLs expire, the oEmbed/ScrapeCreators calls
 * are rate-limited, and a null result is persisted on purpose so a post with no
 * recoverable thumbnail is not re-resolved on every page load.
 */
export async function resolveThumbnail(post: {
  platform: string;
  post_id: string;
  post_url: string;
}): Promise<string | null> {
  // Fresh cache hit?
  try {
    const cached = await sbRest<{ thumbnail_url: string | null; resolved_at: string }[]>(
      `post_thumbnails?select=thumbnail_url,resolved_at&post_id=eq.${encodeURIComponent(post.post_id)}`,
    );
    const row = cached[0];
    if (row && Date.now() - new Date(row.resolved_at).getTime() < THUMB_TTL_MS) {
      return row.thumbnail_url;
    }
  } catch {
    /* fall through to resolve */
  }

  const url =
    post.platform === "tiktok"
      ? await resolveViaTikTok(post.post_url)
      : post.platform === "facebook"
        ? await resolveViaScrapeCreatorsFacebook(post.post_url)
        : await resolveViaScrapeCreators(post.post_url);

  // Persist (even null, so we don't hammer the resolver every load).
  try {
    await fetch(`${process.env.SUPABASE_URL}/rest/v1/post_thumbnails`, {
      method: "POST",
      headers: {
        apikey: KEY(),
        Authorization: `Bearer ${KEY()}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        post_id: post.post_id,
        platform: post.platform,
        thumbnail_url: url,
        resolved_at: new Date().toISOString(),
      }),
      cache: "no-store",
    });
  } catch {
    /* non-fatal */
  }
  return url;
}

export async function getTopPosts(
  range: TopRange,
  platform: TopPlatform = "all",
  fleet: Fleet = "cloud",
): Promise<TopPost[]> {
  const rows = await topRows(range, platform, fleet);
  // A Facebook account is kept as its page number, so it is named by its
  // display name, as on Account performance (Garreth, 2026-12-09: a 1.1M-view
  // reel showed as "61595535211990").
  const [thumbs, fbNames] = await Promise.all([
    Promise.all(rows.map(resolveThumbnail)),
    rows.some((r) => r.platform === "facebook")
      ? sbRest<{ username: string; display_name: string | null }[]>(
          "accounts?select=username,display_name&platform=eq.facebook&display_name=not.is.null",
        ).catch((): { username: string; display_name: string | null }[] => [])
      : Promise.resolve([]),
  ]);
  const fbName = new Map(fbNames.map((a) => [a.username, a.display_name]));
  return rows.map((r, i) => ({
    platform: toPlatform(r.platform),
    account: r.account,
    displayName: r.platform === "facebook" ? (fbName.get(r.account) ?? null) : null,
    postId: r.post_id,
    postUrl: r.post_url,
    views: r.views,
    engagement: r.total_engagement,
    postedAt: r.posted_at,
    caption: r.caption_snippet,
    thumbnailUrl: thumbs[i],
  }));
}
