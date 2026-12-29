/**
 * The Comment Strategy's To-do tasks: approving a picked post's comments
 * before they are bought, her reply to the planted comment once it is up, and
 * the video that answers it.
 *
 * Her reply to the planted comment (Comment Strategy CS-08).
 *
 * Once the delivery check sees the planted story under a picked post, the
 * database sets the set's `reply_status` to `todo` (comment_strategy_after_check).
 * The task names the comment to find and gives the reply to paste; she posts
 * it from the account itself, on the phone. A task stays on the list until it
 * is ticked; a ticked one shows on the day it was ticked.
 */

import { sbRest } from "@/lib/data/supabase";
import { ACCOUNT_FK_COL, type AccountId } from "@/lib/data/account-id";
import type { TodoItem } from "@/lib/data/todo-placeholder";

export const REPLY_DUE = "Any time";

export interface ReplyRow {
  setId: string;
  accountId: AccountId;
  postUrl: string | null;
  planted: string;
  reply: string;
  status: "todo" | "done" | "skipped";
  doneAt: string | null;
}

interface RawSet {
  id: string;
  post_url: string | null;
  reply_status: "todo" | "done" | "skipped";
  reply_done_at: string | null;
  strategy_check_id: number | null;
}
interface RawItem {
  set_id: string;
  kind: string;
  text: string;
}

/** Open replies, and ones ticked since `since` (the start of the day shown). */
export async function readRepliesForBoard(since: string): Promise<ReplyRow[]> {
  const sets = await sbRest<RawSet[]>(
    `comment_sets?select=id,post_url,reply_status,reply_done_at,strategy_check_id&or=(reply_status.eq.todo,reply_done_at.gte.${encodeURIComponent(since)})&reply_status=not.is.null&limit=100`,
  );
  if (!sets.length) return [];
  const ids = sets.map((s) => s.id).join(",");
  const checkIds = sets.map((s) => s.strategy_check_id).filter((x): x is number => x !== null);
  const [items, checks] = await Promise.all([
    sbRest<RawItem[]>(`comment_set_items?select=set_id,kind,text&set_id=in.(${ids})&kind=in.(planted_story,her_reply)`),
    checkIds.length
      ? sbRest<{ id: number; account_id: AccountId }[]>(`comment_strategy_checks?select=id,${ACCOUNT_FK_COL}&id=in.(${checkIds.join(",")})`)
      : Promise.resolve([]),
  ]);
  const accountOf = new Map(checks.map((c) => [c.id, c.account_id]));
  return sets.flatMap((s) => {
    const accountId = s.strategy_check_id !== null ? accountOf.get(s.strategy_check_id) : undefined;
    const planted = items.find((i) => i.set_id === s.id && i.kind === "planted_story")?.text;
    const reply = items.find((i) => i.set_id === s.id && i.kind === "her_reply")?.text;
    if (accountId === undefined || !planted || !reply) return [];
    return [{ setId: s.id, accountId, postUrl: s.post_url, planted, reply, status: s.reply_status, doneAt: s.reply_done_at }];
  });
}

/** The To-do item for one reply. */
export function replyItem(row: ReplyRow, doneAtLabel: (iso: string) => string): TodoItem {
  const ticked = row.status !== "todo";
  return {
    id: `cr${row.setId}`,
    kind: "reply",
    label: "Reply to a comment",
    due: REPLY_DUE,
    status: row.status === "done" ? "logged" : row.status === "skipped" ? "skipped" : "todo",
    reply: { comment: row.planted, text: row.reply, postUrl: row.postUrl },
    ...(ticked && row.doneAt ? { doneAt: doneAtLabel(row.doneAt) } : {}),
  };
}

/**
 * A picked post's comments, waiting for Yurie's yes or no (Garreth,
 * 2026-12-21): nothing is bought from SocialFlared until she approves. Only
 * within a day of the post going up, or of being added by hand
 * (`comments_from`), the window the tick buys in; a decided
 * one shows on the day it was decided.
 */
export const APPROVE_WINDOW_HOURS = 24;

export interface ApprovalRow {
  setId: string;
  accountId: AccountId;
  postUrl: string | null;
  /** When the buying window closes: a day after the post went up or was added by hand. */
  closesAt: string;
  comments: { kind: string; text: string }[];
  status: "todo" | "approved" | "skipped";
  decidedAt: string | null;
}

interface RawApprovalSet {
  id: string;
  post_url: string | null;
  status: string;
  decided_at: string | null;
  strategy_check_id: number;
}

export async function readApprovalsForBoard(since: string, now = new Date()): Promise<ApprovalRow[]> {
  const sets = await sbRest<RawApprovalSet[]>(
    `comment_sets?select=id,post_url,status,decided_at,strategy_check_id&strategy_check_id=not.is.null` +
      `&or=(status.eq.drafted,decided_at.gte.${encodeURIComponent(since)})&limit=100`,
  );
  if (!sets.length) return [];
  const ids = sets.map((s) => s.id).join(",");
  const [items, checks] = await Promise.all([
    sbRest<(RawItem & { position: number })[]>(`comment_set_items?select=set_id,kind,text,position&set_id=in.(${ids})&order=position`),
    sbRest<{ id: number; account_id: AccountId; comments_from: string }[]>(
      `comment_strategy_checks?select=id,${ACCOUNT_FK_COL},comments_from&id=in.(${sets.map((s) => s.strategy_check_id).join(",")})`,
    ),
  ]);
  const checkOf = new Map(checks.map((c) => [c.id, c]));
  return sets.flatMap((s) => {
    const check = checkOf.get(s.strategy_check_id);
    if (!check) return [];
    const closesAt = new Date(Date.parse(check.comments_from) + APPROVE_WINDOW_HOURS * 3_600_000).toISOString();
    const waiting = s.status === "drafted";
    if (waiting && Date.parse(closesAt) <= now.getTime()) return [];
    const comments = items.filter((i) => i.set_id === s.id).map((i) => ({ kind: i.kind, text: i.text }));
    if (!comments.length) return [];
    const status = waiting ? "todo" : s.status === "skipped" ? "skipped" : "approved";
    return [{ setId: s.id, accountId: check.account_id, postUrl: s.post_url, closesAt, comments, status, decidedAt: s.decided_at }];
  });
}

/** The To-do item for one set of comments to approve. */
export function approvalItem(row: ApprovalRow, timeLabel: (iso: string) => string): TodoItem {
  return {
    id: `ca${row.setId}`,
    kind: "approve",
    label: "Approve comments",
    due: `By ${timeLabel(row.closesAt)}`,
    status: row.status === "approved" ? "logged" : row.status === "skipped" ? "skipped" : "todo",
    approve: { comments: row.comments, postUrl: row.postUrl },
    ...(row.status !== "todo" && row.decidedAt ? { doneAt: timeLabel(row.decidedAt) } : {}),
  };
}

/**
 * The video answering a planted comment (Comment Strategy CS-10, Garreth
 * 2026-12-21). Made in the lane of the post the comment is under, due within
 * 4 days of the comment going live, and posted from the same account with
 * Instagram's "reply with video" on that comment. It shows once the lane has
 * made it and its media is there; a ticked one shows on the day it was ticked.
 */
export interface ReplyVideoRow {
  id: number;
  accountId: AccountId;
  postUrl: string | null;
  comment: string;
  dueBy: string;
  status: "made" | "posted" | "skipped";
  doneAt: string | null;
  caption: string | null;
  media: string[];
  song: string | null;
}

interface RawReplyPost {
  id: number;
  account_id: AccountId;
  lane: string;
  post_url: string | null;
  comment_text: string;
  due_by: string;
  status: "made" | "posted" | "skipped";
  content_id: string;
  done_at: string | null;
}

interface RawUnifiedMedia {
  content_type: string;
  content_id: string;
  media_url: string | null;
  media_urls: string[] | null;
  caption: string | null;
  music_label: string | null;
}

export async function readReplyVideosForBoard(since: string): Promise<ReplyVideoRow[]> {
  const rows = await sbRest<RawReplyPost[]>(
    `comment_reply_posts?select=id,${ACCOUNT_FK_COL},lane,post_url,comment_text,due_by,status,content_id,done_at` +
      `&content_id=not.is.null&or=(status.eq.made,done_at.gte.${encodeURIComponent(since)})&order=due_by&limit=100`,
  );
  if (!rows.length) return [];
  const quoted = [...new Set(rows.map((r) => r.content_id))].map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",");
  const content = await sbRest<RawUnifiedMedia[]>(
    `unified_posts?select=content_type,content_id,media_url,media_urls,caption,music_label&content_id=in.(${encodeURIComponent(quoted)})`,
  );
  return rows.flatMap((r) => {
    const c = content.find((x) => x.content_type === r.lane && x.content_id === r.content_id);
    const media = c?.media_urls?.length ? c.media_urls : c?.media_url ? [c.media_url] : [];
    if (!media.length) return [];
    return [
      {
        id: r.id,
        accountId: r.account_id,
        postUrl: r.post_url,
        comment: r.comment_text,
        dueBy: r.due_by,
        status: r.status,
        doneAt: r.done_at,
        caption: c?.caption ?? null,
        media,
        song: c?.music_label?.trim() || null,
      },
    ];
  });
}

/** "By Dec 25", in New York. */
export function dueDayLabel(iso: string): string {
  return `By ${new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(iso))}`;
}

/** The To-do item for one reply video. */
export function replyVideoItem(row: ReplyVideoRow, timeLabel: (iso: string) => string): TodoItem {
  return {
    id: `cv${row.id}`,
    kind: "reply",
    label: "Reply with a video",
    due: dueDayLabel(row.dueBy),
    status: row.status === "posted" ? "logged" : row.status === "skipped" ? "skipped" : "todo",
    reply: { comment: row.comment, text: row.caption ?? "", postUrl: row.postUrl, video: true },
    ...(row.status !== "made" && row.doneAt ? { doneAt: timeLabel(row.doneAt) } : {}),
  };
}
