/**
 * Comment Strategy, group 1 "First-hour check" (CS-02, CS-03, CS-04; plan in
 * docs/COMMENT-STRATEGY-PLAN.md).
 *
 * One tick, every 10 minutes (the `vercel.json` schedule calls /api/comment-strategy/tick):
 *  1. Find new posts: each connected phone-farm Instagram account's newest
 *     posts, straight from Instagram. Nothing waits for Yurie to tick the
 *     To-do or paste a link; the database matches each post to its To-do item
 *     by link or caption (`comment_strategy_link_delivery`).
 *  2. First-hour readings: every post whose 60 minutes are up is read once;
 *     the database saves it and decides the pick (`comment_strategy_record`).
 *     A failed read is tried again next tick, and after 30 minutes the post
 *     shows as missed.
 *  3. A day and a week later: the same post is read again, picked or not.
 *     Posts under 3 days old are also read every 3 hours, so Winning now
 *     shows today's views.
 *  4. Group 2: picked posts get their comment set, and it is bought once
 *     Yurie approved it on her To-do (comment-strategy-buying.ts).
 *
 * Uses the token the Analysis Engine already keeps fresh on each account
 * (`accounts.access_token`); adds no new connection to Meta and costs no
 * credits. Nothing happens until `comment_strategy_settings.started_at` is set.
 */

import { ACCOUNT_FK_COL, ACCOUNT_ID_COL, type AccountId } from "@/lib/data/account-id";
import { sbRest } from "@/lib/data/supabase";
import { liveBuyingDeps, runBuyingStep, type BuyingReport } from "@/server/comment-strategy-buying";

const GRAPH = "https://graph.instagram.com/v23.0";
/** Posts older than this are not looked for: their first hour is long gone. */
const LOOK_BACK_HOURS = 6;
const NEWEST_POSTS = 5;
const PARALLEL = 4;
/** About 100 posts are under 3 days old; 24 every 10 minutes reads each well within its 3 hours. */
const REFRESH_PER_TICK = 24;

type Fetch = typeof fetch;

export interface Reading {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
}

export interface TickReport {
  dry: boolean;
  off: boolean;
  accounts: number;
  accountErrors: { account: string; error: string }[];
  found: number;
  added: number;
  firstHour: { account: string; mediaId: string; result: string; views: number | null }[];
  followUps: { account: string; mediaId: string; kind: "day1" | "week1"; views: number | null; error?: string }[];
  /** Posts under 3 days old whose views were read again for Winning now. */
  refreshed: number;
  /** Group 2: sets asked for and bought (comment-strategy-buying.ts). */
  buying?: BuyingReport;
  /** CS-10: made comment reply videos given to their account this tick, or why that failed. */
  pinned?: number | string;
}

interface Account {
  id: AccountId;
  username: string | null;
  access_token: string | null;
}

interface CheckRow {
  id: number;
  due_at?: string;
  account_id: AccountId;
  account_handle: string;
  media_id: string;
}

interface Media {
  id: string;
  caption?: string;
  timestamp: string;
  permalink?: string;
  media_type?: string;
  media_product_type?: string;
}

async function graph(path: string, token: string, f: Fetch): Promise<Record<string, unknown>> {
  const sep = path.includes("?") ? "&" : "?";
  // The token travels in the query, as the Analysis Engine sends it; the URL is never logged.
  const res = await f(`${GRAPH}/${path}${sep}access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = body.error as { message?: string } | undefined;
    throw new Error(`Instagram ${res.status}: ${err?.message ?? "no answer"}`.slice(0, 300));
  }
  return body;
}

/** Instagram's insights answer as one flat reading. A metric Instagram leaves out stays null. */
export function parseInsights(body: unknown): Reading {
  const data = ((body as { data?: unknown })?.data ?? []) as { name?: string; values?: { value?: unknown }[]; total_value?: { value?: unknown } }[];
  const get = (name: string): number | null => {
    const m = data.find((d) => d.name === name);
    const v = m?.values?.[0]?.value ?? m?.total_value?.value;
    return typeof v === "number" ? v : null;
  };
  return { views: get("views"), reach: get("reach"), likes: get("likes"), comments: get("comments"), shares: get("shares"), saves: get("saved") };
}

/** One post's numbers now. A post type that refuses the full list is asked for the basic three. */
export async function readPost(mediaId: string, token: string, f: Fetch = fetch): Promise<Reading> {
  try {
    return parseInsights(await graph(`${mediaId}/insights?metric=views,reach,likes,comments,shares,saved`, token, f));
  } catch (err) {
    if (!/metric/i.test(err instanceof Error ? err.message : "")) throw err;
    return parseInsights(await graph(`${mediaId}/insights?metric=views,likes,comments`, token, f));
  }
}

/** The posts worth adding: new enough to still be read near their 60-minute mark, and not before go-live. */
export function postsToAdd(media: Media[], account: { id: AccountId; username: string }, startedAt: Date, now: Date): Record<string, unknown>[] {
  const from = Math.max(startedAt.getTime(), now.getTime() - LOOK_BACK_HOURS * 3_600_000);
  return media
    .filter((m) => m.id && m.timestamp && Date.parse(m.timestamp) >= from)
    .map((m) => ({
      account_id: account.id,
      account_handle: account.username,
      media_id: m.id,
      permalink: m.permalink ?? null,
      media_type: m.media_product_type && m.media_product_type !== "FEED" ? m.media_product_type : (m.media_type ?? null),
      caption: m.caption ?? null,
      posted_at: new Date(m.timestamp).toISOString(),
    }));
}

/** Past this, a reading is not a first hour any more (the database marks the post missed at the same point). */
const READ_WINDOW_MINUTES = 30;

export function tooLateToRead(dueAt: string | undefined, now: Date): boolean {
  return !!dueAt && now.getTime() > Date.parse(dueAt) + READ_WINDOW_MINUTES * 60_000;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase RPC HTTP ${res.status} on ${fn} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

/** Runs `work` over `items`, a few at a time. */
async function inBatches<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += PARALLEL) await Promise.all(items.slice(i, i + PARALLEL).map(work));
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/** One tick. `dry` reads Instagram and the database and writes nothing. */
export async function runCommentStrategyTick({ dry = false, f = fetch }: { dry?: boolean; f?: Fetch } = {}): Promise<TickReport> {
  const report: TickReport = { dry, off: false, accounts: 0, accountErrors: [], found: 0, added: 0, firstHour: [], followUps: [], refreshed: 0 };
  const [settings] = await sbRest<{ started_at: string | null }[]>("comment_strategy_settings?select=started_at");
  if (!settings?.started_at && !dry) return { ...report, off: true };
  const now = new Date();
  const startedAt = settings?.started_at ? new Date(settings.started_at) : new Date(now.getTime() - LOOK_BACK_HOURS * 3_600_000);
  report.off = !settings?.started_at;

  // The physical fleet only (phones): Cloud accounts are not part of the plan.
  const accounts = (
    await sbRest<Account[]>(`accounts?select=${ACCOUNT_ID_COL},username,access_token&platform=eq.instagram&is_active=eq.true&access_token=not.is.null&device_id=not.is.null&order=username`)
  ).filter((a): a is Account & { username: string; access_token: string } => !!a.username && !!a.access_token);
  report.accounts = accounts.length;
  const tokens = new Map(accounts.map((a) => [a.id, a.access_token]));

  // 1. New posts.
  const found: Record<string, unknown>[] = [];
  await inBatches(accounts, async (a) => {
    try {
      const body = await graph(`me/media?fields=id,caption,timestamp,permalink,media_type,media_product_type&limit=${NEWEST_POSTS}`, a.access_token, f);
      found.push(...postsToAdd((body.data ?? []) as Media[], a, startedAt, now));
    } catch (err) {
      report.accountErrors.push({ account: a.username, error: message(err) });
    }
  });
  report.found = found.length;
  if (!dry && found.length) report.added = (await rpc<number>("comment_strategy_add_posts", { p_posts: found })) ?? 0;

  // 2. First-hour readings that are due.
  const due = await sbRest<CheckRow[]>(`comment_strategy_checks?select=id,${ACCOUNT_FK_COL},account_handle,media_id,due_at&status=eq.waiting&due_at=lte.${now.toISOString()}&order=due_at&limit=50`);
  await inBatches(due, async (c) => {
    const token = tokens.get(c.account_id);
    let reading: Reading | null = null;
    let error: string | null = token ? null : "The account has no Instagram connection any more";
    // After a stretch of failed ticks a post can be hours past its hour: its views now are not its first hour.
    const late = tooLateToRead(c.due_at, now);
    if (late) error = "Its first hour had passed before the check could run";
    if (token && !late) {
      try {
        reading = await readPost(c.media_id, token, f);
        if (reading.views === null) error = "Instagram gave no views for this post yet";
      } catch (err) {
        error = message(err);
      }
    }
    const result = dry ? (error ? `would retry: ${error}` : "would check") : ((await rpc<string>("comment_strategy_record", { p_id: c.id, p_reading: error ? null : reading, p_error: error })) ?? "?");
    report.firstHour.push({ account: c.account_handle, mediaId: c.media_id, result, views: reading?.views ?? null });
  });

  // 3. A day and a week later. Each gets a day's window to be read in.
  const hours = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const later: (CheckRow & { kind: "day1" | "week1" })[] = [
    ...(await sbRest<CheckRow[]>(`comment_strategy_checks?select=id,${ACCOUNT_FK_COL},account_handle,media_id&status=eq.checked&day1_at=is.null&posted_at=lte.${hours(24)}&posted_at=gt.${hours(48)}&limit=50`)).map((c) => ({ ...c, kind: "day1" as const })),
    ...(await sbRest<CheckRow[]>(`comment_strategy_checks?select=id,${ACCOUNT_FK_COL},account_handle,media_id&status=eq.checked&week1_at=is.null&posted_at=lte.${hours(168)}&posted_at=gt.${hours(192)}&limit=50`)).map((c) => ({ ...c, kind: "week1" as const })),
  ];
  await inBatches(later, async (c) => {
    const token = tokens.get(c.account_id);
    if (!token) return;
    try {
      const r = await readPost(c.media_id, token, f);
      if (r.views === null) throw new Error("Instagram gave no views");
      if (!dry) await rpc("comment_strategy_followup", { p_id: c.id, p_kind: c.kind, p_views: r.views, p_comments: r.comments });
      report.followUps.push({ account: c.account_handle, mediaId: c.media_id, kind: c.kind, views: r.views });
    } catch (err) {
      // Left unread; the next tick tries again until its window closes.
      report.followUps.push({ account: c.account_handle, mediaId: c.media_id, kind: c.kind, views: null, error: message(err) });
    }
  });

  // Views now, for Winning now. The longest unread first; the first reading comes an hour after the first-hour one.
  const stale = await sbRest<CheckRow[]>(
    `comment_strategy_checks?select=id,${ACCOUNT_FK_COL},account_handle,media_id&status=in.(checked,missed)&posted_at=gt.${hours(72)}&posted_at=lte.${hours(2)}` +
      `&or=(latest_at.is.null,latest_at.lte.${hours(3)})&order=latest_at.asc.nullsfirst&limit=${REFRESH_PER_TICK}`,
  );
  await inBatches(stale, async (c) => {
    const token = tokens.get(c.account_id);
    const views = token ? await readPost(c.media_id, token, f).then((r) => r.views, () => null) : null;
    // Saved without views too: the time moves on, so a post that is gone does not come first every tick.
    if (!dry) await rpc("comment_strategy_latest", { p_id: c.id, p_views: views });
    if (views !== null) report.refreshed += 1;
  });

  // 4. Sets for picked posts, and buying them (group 2).
  report.buying = await runBuyingStep(liveBuyingDeps(rpc, saveStrategyNote), dry);

  // 5. Comment reply videos (CS-10): a made one goes to the account it answers for, which keeps it out of the
  // Smart Scheduler. The lane may mark its story used before its own row exists, so each tick sweeps.
  if (!dry) {
    try {
      report.pinned = (await rpc<number>("comment_reply_pin_due", {})) ?? 0;
    } catch (err) {
      report.pinned = message(err);
    }
  }

  return report;
}

/** The plain-words reason a picked post's set was not bought yet, shown on the Comment Strategy page; null clears it. */
async function saveStrategyNote(setId: string, note: string | null): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
  await fetch(`${process.env.SUPABASE_URL}/rest/v1/comment_sets?id=eq.${encodeURIComponent(setId)}`, {
    method: "PATCH",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ strategy_note: note }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
}
