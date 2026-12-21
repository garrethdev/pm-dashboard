/**
 * Comment Generator (asked for in a session on 2026-12-01).
 *
 * Someone picks posted posts on the dashboard, a comment set is queued for each
 * (`comment_sets_request`), and the n8n writer `[Comments] Set Writer` is woken
 * to write them from the real comments under each post's source story. The
 * batch page then reads the sets back until every one is written. A set can be
 * regenerated whole or in part, and bought on SocialFlared from the same page
 * (see `src/lib/socialflared.ts`). There is no approval step (same session).
 *
 * Reads only; the writes (queue, regenerate, cancel, discard, order) are in
 * `comment-writes.ts`, so the read-only MCP server can import this file.
 *
 * `comment_sets` and `comment_set_items` are service-role only (RLS on, no
 * policies), so every read and write here runs server-side with the service
 * key. Nothing is cached: a set changes from "writing" to "written" while the
 * page is open, and a cached copy would keep showing the spinner.
 */

import { sbRest, sbRpc } from "@/lib/data/supabase";
import { postLinkKey } from "@/lib/post-link";

import type { AnalyticsPlatform } from "@/lib/platform";

export const COMMENT_PLATFORMS = ["instagram", "tiktok", "facebook"] as const;
export type CommentPlatform = (typeof COMMENT_PLATFORMS)[number] & AnalyticsPlatform;

export function isCommentPlatform(v: unknown): v is CommentPlatform {
  return typeof v === "string" && (COMMENT_PLATFORMS as readonly string[]).includes(v);
}

export { COMMENT_COUNT } from "@/lib/comment-count";

/** How many days back the Generate list reaches (7 at first; 3 from 2026-12-02). */
export const POST_LIST_DAYS = 3;
/** The writer takes up to 30 sets a run; one press of Generate never queues more. */
export const MAX_POSTS_PER_BATCH = 30;

/** One posted post the Generate list offers. */
export interface CommentPost {
  platform: CommentPlatform;
  postId: string;
  postUrl: string | null;
  postedAt: string;
  account: string;
  /** The account's name, as set on its Accounts page; searchable with the handle. */
  displayName: string | null;
  geelarkProfile: string | null;
  phone: string | null;
  contentType: string;
  contentId: string;
  caption: string | null;
  views: number | null;
  engagement: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  /** The comment set this post already has, if any. */
  setId: string | null;
  setStatus: CommentSetStatus | null;
  setComments: number;
  /** Not posted yet: handed out on the To-do and still waiting to go out. No link and no numbers. */
  upcoming: boolean;
}

export type CommentSetStatus =
  | "writing"
  | "drafted"
  | "failed"
  | "approved"
  | "ordered"
  | "delivered"
  | "skipped"
  | "control";

export type CommentKind = "real" | "conversation" | "challenge" | "her_reply" | "planted_story";
export type CommentSource = "copied" | "reworded" | "written";

export interface CommentItem {
  position: number;
  kind: CommentKind;
  text: string;
  replyTo: number | null;
  source: CommentSource | null;
  sourceText: string | null;
  status: "planned" | "delivered" | "missing";
}

export interface CommentSet {
  id: string;
  batchId: string | null;
  platform: CommentPlatform;
  contentType: string;
  contentId: string;
  account: string | null;
  /** The account's name (accounts.display_name). Facebook handles are profile numbers, so this is what they show. */
  accountName: string | null;
  postUrl: string | null;
  postedOn: string | null;
  status: CommentSetStatus;
  /** How many comments the set has (her reply not counted): chosen when Generate is pressed, 10 by default. */
  target: number;
  /** Positions being rewritten right now; null when the whole set is. */
  regenerating: number[] | null;
  writerError: string | null;
  writerNotes: string | null;
  orderStatus: "placing" | "placed" | null;
  orderId: string | null;
  orderPremium: boolean | null;
  orderQuantity: number | null;
  orderCost: number | null;
  orderedAt: string | null;
  orderedBy: string | null;
  createdAt: string;
  updatedAt: string;
  items: CommentItem[];
}

interface RawPost {
  platform: string;
  post_id: string;
  post_url: string | null;
  posted_at: string;
  account_handle: string;
  display_name: string | null;
  geelark_profile: string | null;
  phone: string | null;
  content_type: string;
  content_id: string;
  caption: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  engagement: number | null;
  set_id: string | null;
  set_status: CommentSetStatus | null;
  set_comments: number | null;
}

const num = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));

/** Every post with numbers from the last week, newest first. */
export async function getCommentPosts(days = POST_LIST_DAYS): Promise<CommentPost[]> {
  const rows = await sbRpc<RawPost[]>("comment_post_list", { p_days: days });
  return rows
    .filter((r) => isCommentPlatform(r.platform))
    .map((r) => {
      const likes = num(r.likes);
      const comments = num(r.comments);
      const shares = num(r.shares);
      // total_engagement is filled by the Instagram and TikTok ingests; Facebook's
      // reads leave it empty, so it is summed from what the read did carry.
      const summed = [likes, comments, shares].some((v) => v !== null) ? (likes ?? 0) + (comments ?? 0) + (shares ?? 0) : null;
      return {
        platform: r.platform as CommentPlatform,
        postId: r.post_id,
        postUrl: r.post_url,
        postedAt: r.posted_at,
        account: r.account_handle,
        displayName: r.display_name,
        geelarkProfile: r.geelark_profile,
        phone: r.phone,
        contentType: r.content_type,
        contentId: r.content_id,
        caption: r.caption,
        views: num(r.views),
        engagement: num(r.engagement) ?? summed,
        likes,
        comments,
        shares,
        setId: r.set_id,
        setStatus: r.set_status,
        setComments: r.set_comments ?? 0,
        upcoming: false,
      };
    });
}

/**
 * The Generate list: the posts of the last few days with their numbers, and
 * the posts handed out on the To-do that have not gone out yet (2026-12-02).
 * An upcoming post has no link, so its comments can be written now and bought
 * once the link is known.
 */
export async function getCommentPostList(): Promise<CommentPost[]> {
  const [posted, fromTodo] = await Promise.all([getCommentPosts(), getTodoPosts()]);
  // A post that is out and linked on the To-do but not read by the analytics yet is listed from the To-do,
  // with no numbers, so a pasted link still finds it (2026-12-02). Once the analytics has it, that row wins.
  const known = new Set(posted.map((p) => postLinkKey(p.postUrl)).filter(Boolean));
  const todo = fromTodo.filter((p) => p.upcoming || !known.has(postLinkKey(p.postUrl)));
  return [...todo, ...posted];
}

interface RawDelivery {
  id: number;
  content_type: string;
  source_id: string;
  account_id: string | number | null;
  device_id: string | number | null;
  status: string;
  post_url: string | null;
  due_at: string | null;
  done_at: string | null;
  created_at: string;
}

const inList = (values: (string | number)[]) => `(${[...new Set(values)].map((v) => `"${String(v).replace(/"/g, "")}"`).join(",")})`;

/**
 * Generate list rows from the To-do: posts still waiting to go out (queued, or
 * scheduled inside the app), and posts marked posted with their link in the
 * last few days, which the analytics may not have read yet.
 */
async function getTodoPosts(): Promise<CommentPost[]> {
  const since = new Date(Date.now() - POST_LIST_DAYS * 86_400_000).toISOString();
  const deliveries = await sbRest<RawDelivery[]>(
    "post_deliveries?select=id,content_type,source_id,account_id,device_id,status,post_url,due_at,done_at,created_at" +
      `&or=(and(status.in.(queued,scheduled),post_url.is.null),and(status.eq.posted,post_url.not.is.null,done_at.gte.${since}))` +
      "&order=due_at.asc.nullslast",
  );
  if (!deliveries.length) return [];
  const accountIds = deliveries.map((d) => d.account_id).filter((v): v is string | number => v !== null);
  const deviceIds = deliveries.map((d) => d.device_id).filter((v): v is string | number => v !== null);
  const contentIds = deliveries.map((d) => d.source_id);
  // Only the columns needed: `accounts` also holds passwords and tokens.
  const [accounts, devices, unified, sets] = await Promise.all([
    accountIds.length
      ? sbRest<{ id: string | number; username: string | null; display_name: string | null; platform: string | null; geelark_profile: string | null }[]>(
          `accounts?select=id,username,display_name,platform,geelark_profile&id=in.${inList(accountIds)}`,
        )
      : Promise.resolve([]),
    deviceIds.length ? sbRest<{ id: string | number; name: string | null }[]>(`devices?select=id,name&id=in.${inList(deviceIds)}`) : Promise.resolve([]),
    sbRest<{ content_id: string; platform: string | null; caption: string | null }[]>(
      `unified_posts?select=content_id,platform,caption&content_id=in.${inList(contentIds)}`,
    ),
    sbRest<{ id: string; content_type: string; content_id: string; platform: string; status: CommentSetStatus; comment_set_items: { count: number }[] }[]>(
      `comment_sets?select=id,content_type,content_id,platform,status,comment_set_items(count)&content_id=in.${inList(contentIds)}`,
    ),
  ]);
  const accountBy = new Map(accounts.map((a) => [String(a.id), a]));
  const deviceBy = new Map(devices.map((d) => [String(d.id), d.name]));
  const out: CommentPost[] = [];
  for (const d of deliveries) {
    const a = d.account_id !== null ? accountBy.get(String(d.account_id)) : undefined;
    const platform = (a?.platform ?? "").toLowerCase();
    if (!a?.username || !isCommentPlatform(platform)) continue;
    const caption =
      unified.find((u) => u.content_id === d.source_id && (u.platform ?? "").toLowerCase() === platform)?.caption ??
      unified.find((u) => u.content_id === d.source_id)?.caption ??
      null;
    const set = sets.find((x) => x.content_type === d.content_type && x.content_id === d.source_id && x.platform === platform);
    const isUpcoming = d.status !== "posted";
    // The link must be this account's platform; a stray link is left off rather than shown on the wrong post.
    const link = !isUpcoming && d.post_url && linkPlatform(d.post_url) === platform ? d.post_url : null;
    if (!isUpcoming && !link) continue;
    out.push({
      platform,
      postId: `delivery-${d.id}`,
      postUrl: link,
      postedAt: (isUpcoming ? d.due_at : d.done_at) ?? d.created_at,
      account: a.username,
      displayName: a.display_name,
      geelarkProfile: a.geelark_profile,
      phone: d.device_id !== null ? (deviceBy.get(String(d.device_id)) ?? null) : null,
      contentType: d.content_type,
      contentId: d.source_id,
      caption,
      views: null,
      engagement: null,
      likes: null,
      comments: null,
      shares: null,
      setId: set?.id ?? null,
      setStatus: set?.status ?? null,
      setComments: set?.comment_set_items?.[0]?.count ?? 0,
      upcoming: isUpcoming,
    });
  }
  return out;
}

interface RawSet {
  id: string;
  batch_id: string | null;
  platform: string;
  content_type: string;
  content_id: string;
  account_handle: string | null;
  username: string | null;
  post_url: string | null;
  posting_date: string | null;
  status: CommentSetStatus;
  comment_target: number | null;
  regenerate_positions: number[] | null;
  writer_error: string | null;
  writer_notes: string | null;
  order_status: "placing" | "placed" | null;
  order_id: string | null;
  order_premium: boolean | null;
  order_quantity: number | null;
  order_cost: number | string | null;
  ordered_at: string | null;
  ordered_by: string | null;
  created_at: string;
  updated_at: string;
  comment_set_items?: RawItem[];
}

interface RawItem {
  position: number;
  kind: CommentKind;
  text: string;
  reply_to: number | null;
  source: CommentSource | null;
  source_text: string | null;
  status: "planned" | "delivered" | "missing";
}

const SET_COLS =
  "id,batch_id,platform,content_type,content_id,account_handle,username,post_url,posting_date,status,comment_target," +
  "regenerate_positions,writer_error,writer_notes,order_status,order_id,order_premium,order_quantity,order_cost," +
  "ordered_at,ordered_by,created_at,updated_at";
const ITEM_COLS = "position,kind,text,reply_to,source,source_text,status";

function toSet(r: RawSet): CommentSet {
  return {
    id: r.id,
    batchId: r.batch_id,
    platform: (isCommentPlatform(r.platform) ? r.platform : "instagram") as CommentPlatform,
    contentType: r.content_type,
    contentId: r.content_id,
    account: r.account_handle ?? r.username,
    accountName: null,
    postUrl: r.post_url,
    postedOn: r.posting_date,
    status: r.status,
    target: r.comment_target ?? 10,
    regenerating: r.status === "writing" ? r.regenerate_positions : null,
    writerError: r.writer_error,
    writerNotes: r.writer_notes,
    orderStatus: r.order_status,
    orderId: r.order_id,
    orderPremium: r.order_premium,
    orderQuantity: r.order_quantity,
    orderCost: num(r.order_cost),
    orderedAt: r.ordered_at,
    orderedBy: r.ordered_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    items: (r.comment_set_items ?? [])
      .map((i) => ({
        position: i.position,
        kind: i.kind,
        text: i.text,
        replyTo: i.reply_to,
        source: i.source,
        sourceText: i.source_text,
        status: i.status,
      }))
      .sort((a, b) => a.position - b.position),
  };
}

/**
 * Account names by platform and handle, to put a name on a set. Only the three
 * columns needed are read: `accounts` also holds passwords and tokens.
 */
async function accountNames(): Promise<Map<string, string>> {
  const rows = await sbRest<{ username: string | null; display_name: string | null; platform: string | null }[]>(
    "accounts?select=username,display_name,platform&display_name=not.is.null",
  );
  const out = new Map<string, string>();
  for (const r of rows) {
    if (r.username && r.display_name) out.set(`${(r.platform ?? "").toLowerCase()}:${r.username.toLowerCase()}`, r.display_name);
  }
  return out;
}

/** The platform a post link belongs to, from its address. */
export function linkPlatform(url: string): CommentPlatform | null {
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/.test(host)) return "facebook";
  return null;
}

/**
 * A set made before its post went out has no link. Once someone adds the link
 * on the To-do (post_deliveries.post_url), the set uses it, so Buy needs no
 * typing (2026-12-02). Matched by content and by the link's platform.
 */
async function todoLinks(sets: CommentSet[]): Promise<Map<string, string>> {
  const missing = sets.filter((s) => !s.postUrl);
  const out = new Map<string, string>();
  if (!missing.length) return out;
  const rows = await sbRest<{ content_type: string; source_id: string; post_url: string }[]>(
    `post_deliveries?select=content_type,source_id,post_url&post_url=not.is.null&source_id=in.${inList(missing.map((s) => s.contentId))}&order=updated_at.desc`,
  );
  for (const s of missing) {
    const hit = rows.find((r) => r.content_type === s.contentType && r.source_id === s.contentId && linkPlatform(r.post_url) === s.platform);
    if (hit) out.set(s.id, hit.post_url);
  }
  return out;
}

async function withNames<T extends CommentSet>(sets: T[]): Promise<T[]> {
  if (!sets.length) return sets;
  const [names, links] = await Promise.all([
    accountNames().catch(() => new Map<string, string>()),
    todoLinks(sets).catch(() => new Map<string, string>()),
  ]);
  return sets.map((s) => ({
    ...s,
    accountName: s.account ? (names.get(`${s.platform}:${s.account.toLowerCase()}`) ?? null) : null,
    postUrl: s.postUrl ?? links.get(s.id) ?? null,
  }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

/** The sets one press of Generate made, in the order the posts were picked. */
export async function getBatchSets(batchId: string): Promise<CommentSet[]> {
  if (!isUuid(batchId)) return [];
  const rows = await sbRest<RawSet[]>(
    `comment_sets?select=${SET_COLS},comment_set_items(${ITEM_COLS})&batch_id=eq.${batchId}&order=created_at.asc,id.asc`,
  );
  return withNames(rows.map(toSet));
}

/** One set with its comments, for the modal on the main page. */
export async function getCommentSet(setId: string): Promise<CommentSet | null> {
  if (!isUuid(setId)) return null;
  const rows = await sbRest<RawSet[]>(`comment_sets?select=${SET_COLS},comment_set_items(${ITEM_COLS})&id=eq.${setId}`);
  return rows[0] ? (await withNames([toSet(rows[0])]))[0]! : null;
}

/**
 * Every post that got comments from the Comment Generator, newest first: the
 * main page's history. Sets the old hourly robot wrote (no batch) are left
 * out (same session: the history is what was made with the tool).
 */
export async function getPastCommentSets(limit = 200): Promise<(CommentSet & { commentCount: number })[]> {
  const rows = await sbRest<(RawSet & { comment_set_items: { count: number }[] })[]>(
    `comment_sets?select=${SET_COLS},comment_set_items(count)&batch_id=not.is.null&status=neq.control&order=updated_at.desc&limit=${limit}`,
  );
  return withNames(
    rows.map((r) => {
      const count = r.comment_set_items?.[0]?.count ?? 0;
      return { ...toSet({ ...r, comment_set_items: [] }), commentCount: count };
    }),
  );
}

/** What the Generate list sends for each picked post. */
export interface PickedPost {
  platform: CommentPlatform;
  postId: string;
  postUrl: string | null;
  account: string;
  geelarkProfile: string | null;
  contentType: string;
  contentId: string;
  postedAt: string;
  /** How many comments to write, 5 to 30. */
  count: number;
}

/** The comments that get ordered: every one except her own reply, in posting order. */
export function orderableComments(set: CommentSet): string[] {
  return set.items.filter((i) => i.kind !== "her_reply").map((i) => i.text);
}
