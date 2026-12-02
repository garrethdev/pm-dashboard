/**
 * Comment Generator: look up a pasted post link the dashboard does not know
 * yet (2026-12-02). Instagram posts reach the dashboard only when the Analysis
 * Engine runs (Sunday, Monday, Wednesday and Friday mornings), so a post made
 * after a run is missing until the next one; the reel that showed this was
 * nikki_wilsonxoxo's SW-031 at 258k views.
 *
 * The link is read from ScrapeCreators (1 credit), the account must be one of
 * ours, and the post is matched to its scheduled content by caption, so its
 * comments are written from the right story. Instagram and TikTok; Facebook
 * posts come in every day through their own robot.
 *
 * Reads only: nothing is saved until Generate is pressed.
 */

import type { CommentPlatform, CommentPost, CommentSetStatus } from "@/lib/data/comments";
import { linkPlatform } from "@/lib/data/comments";
import { sbRest } from "@/lib/data/supabase";

export class LookupRefused extends Error {}

interface Scraped {
  handle: string;
  caption: string;
  postId: string;
  postUrl: string;
  postedAt: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}

const SC = "https://api.scrapecreators.com";
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function sc(path: string): Promise<Record<string, unknown>> {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) throw new Error("SCRAPECREATORS_API_KEY is not configured");
  const res = await fetch(`${SC}${path}`, { headers: { "x-api-key": key }, signal: AbortSignal.timeout(25_000), cache: "no-store" });
  if (!res.ok) throw new LookupRefused(res.status === 404 ? "That post could not be found. Is it public?" : `The post could not be read (ScrapeCreators ${res.status}).`);
  return (await res.json()) as Record<string, unknown>;
}

/** Reads a value deep inside a reply without trusting its shape. */
const at = (o: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>((cur, k) => (cur && typeof cur === "object" ? (cur as Record<string | number, unknown>)[k] : undefined), o);
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

async function scrapeInstagram(url: string): Promise<Scraped> {
  const body = await sc(`/v1/instagram/post?trim=true&url=${encodeURIComponent(url)}`);
  const m = at(body, "xdt_shortcode_media") ?? at(body, "data", "xdt_shortcode_media");
  const code = str(at(m, "shortcode"));
  if (!code) throw new LookupRefused("That post could not be found. Is it public?");
  return {
    handle: str(at(m, "owner", "username")),
    caption: str(at(m, "edge_media_to_caption", "edges", 0, "node", "text")),
    postId: str(at(m, "id")) || code,
    postUrl: `https://www.instagram.com/${at(m, "is_video") ? "reel" : "p"}/${code}/`,
    postedAt: new Date(Number(at(m, "taken_at_timestamp")) * 1000).toISOString(),
    views: n(at(m, "video_play_count")),
    likes: n(at(m, "edge_media_preview_like", "count")),
    comments: n(at(m, "edge_media_to_parent_comment", "count") ?? at(m, "edge_media_preview_comment", "count")),
    shares: null,
  };
}

async function scrapeTikTok(url: string): Promise<Scraped> {
  const body = await sc(`/v2/tiktok/video?trim=true&url=${encodeURIComponent(url)}`);
  const v = at(body, "aweme_detail") ?? body;
  const id = str(at(v, "aweme_id"));
  if (!id) throw new LookupRefused("That post could not be found. Is it public?");
  const handle = str(at(v, "author", "unique_id"));
  return {
    handle,
    caption: str(at(v, "desc")),
    postId: id,
    postUrl: `https://www.tiktok.com/@${handle}/video/${id}`,
    postedAt: new Date(Number(at(v, "create_time")) * 1000).toISOString(),
    views: n(at(v, "statistics", "play_count")),
    likes: n(at(v, "statistics", "digg_count")),
    comments: n(at(v, "statistics", "comment_count")),
    shares: n(at(v, "statistics", "share_count")),
  };
}

/** Lower case letters and digits only, for matching a caption against its scheduled copy. */
const squash = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Looks up one pasted link and returns it as a Generate list row, or throws LookupRefused with the reason. */
export async function lookupPostByLink(raw: string): Promise<CommentPost> {
  const link = raw.trim();
  const platform = linkPlatform(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  if (platform !== "instagram" && platform !== "tiktok") {
    throw new LookupRefused(platform === "facebook" ? "Facebook posts can't be looked up by link; they arrive every day by themselves." : "Paste an Instagram or TikTok post link.");
  }
  const url = /^https?:\/\//i.test(link) ? link : `https://${link}`;
  const post = platform === "instagram" ? await scrapeInstagram(url) : await scrapeTikTok(url);

  // Only the columns needed: `accounts` also holds passwords and tokens.
  const accounts = await sbRest<{ username: string; display_name: string | null; platform: string; geelark_profile: string | null; device_id: string | number | null }[]>(
    `accounts?select=username,display_name,platform,geelark_profile,device_id&platform=ilike.${platform}&username=ilike.${encodeURIComponent(post.handle)}`,
  );
  const account = accounts[0];
  if (!account) throw new LookupRefused(`This post is by @${post.handle}, which is not one of our accounts.`);

  // The scheduled content it was made from: same account, posted around then, same start of caption.
  const since = new Date(new Date(post.postedAt).getTime() - 10 * 86_400_000).toISOString().slice(0, 10);
  const until = new Date(new Date(post.postedAt).getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
  const candidates = account.geelark_profile
    ? await sbRest<{ content_type: string; content_id: string; platform: string | null; caption: string | null }[]>(
        `unified_posts?select=content_type,content_id,platform,caption&geelark_profile=eq.${encodeURIComponent(account.geelark_profile)}` +
          `&posting_date=gte.${since}&posting_date=lte.${until}`,
      )
    : [];
  const key = squash(post.caption).slice(0, 40);
  const matches = key.length >= 12 ? candidates.filter((c) => squash(c.caption).startsWith(key) || key.startsWith(squash(c.caption).slice(0, 40))) : [];
  const content = matches.find((c) => (c.platform ?? "").toLowerCase() === platform) ?? matches[0];
  if (!content) throw new LookupRefused("This post could not be matched to one of our scheduled posts, so its comments can't be written from its story.");

  const [devices, sets] = await Promise.all([
    account.device_id !== null ? sbRest<{ name: string | null }[]>(`devices?select=name&id=eq.${encodeURIComponent(String(account.device_id))}`) : Promise.resolve([]),
    sbRest<{ id: string; status: CommentSetStatus; comment_set_items: { count: number }[] }[]>(
      `comment_sets?select=id,status,comment_set_items(count)&content_type=eq.${encodeURIComponent(content.content_type)}` +
        `&content_id=eq.${encodeURIComponent(content.content_id)}&platform=eq.${platform}`,
    ),
  ]);
  const set = sets[0];
  const engagement = [post.likes, post.comments, post.shares].some((v) => v !== null) ? (post.likes ?? 0) + (post.comments ?? 0) + (post.shares ?? 0) : null;
  return {
    platform: platform as CommentPlatform,
    postId: post.postId,
    postUrl: post.postUrl,
    postedAt: post.postedAt,
    account: account.username,
    displayName: account.display_name,
    geelarkProfile: account.geelark_profile,
    phone: devices[0]?.name ?? null,
    contentType: content.content_type,
    contentId: content.content_id,
    caption: post.caption || content.caption,
    views: post.views,
    engagement,
    likes: post.likes,
    comments: post.comments,
    shares: post.shares,
    setId: set?.id ?? null,
    setStatus: set?.status ?? null,
    setComments: set?.comment_set_items?.[0]?.count ?? 0,
    upcoming: false,
  };
}
