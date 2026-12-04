import { INVENTORY_TAG, TTL, cachedFetcher } from "@/lib/data/cache";
import { sbRest } from "@/lib/data/supabase";
import { sbFetch } from "@/lib/data/warmup-sessions";
import {
  STORIES_PER_WEEK,
  STORY_CHARACTER,
  storyAccounts,
  storyStatus,
  type MediaType,
  type StoryAccountRow,
} from "@/lib/data/story-highlight-rules";

/**
 * Story/Highlight rows (Character 6): reading them for the To-do and
 * Inventory, and ticking them. The rules: story-highlight-rules.ts. The daily
 * planner: src/server/story-highlights.ts.
 *
 * Its own table, `story_highlight_posts`, and never `post_deliveries`: the
 * health views count every row there as a post sent, so a story handed out
 * the regular way would count toward an account's posting (Garreth: stories
 * never do). Service role only, like `post_deliveries`.
 */

export const STORY_TABLE = "story_highlight_posts";

export type StoryPostingStatus = "unplaced" | "queued" | "posted" | "expired";

export interface StoryRow {
  content_id: string;
  code: string;
  media_type: MediaType;
  category: string;
  media_url: string;
  account_id: string | null;
  due_date: string | null;
  posting_status: StoryPostingStatus;
  posted_at: string | null;
  highlight_added: boolean;
  done_by: string | null;
}

const ROW_COLS =
  "content_id,code,media_type,category,media_url,account_id:account_id::text,due_date,posting_status,posted_at,highlight_added,done_by";

/** Every live Character 6 Instagram and Facebook account, as the rules read them. */
export async function readCharacterAccounts(): Promise<StoryAccountRow[]> {
  const rows = await sbRest<
    (Omit<StoryAccountRow, "banned"> & { banned_at: string | null })[]
  >(
    "accounts?select=id:id::text,platform,character,is_active,banned_at,posting_paused,delivery_mode,device_id," +
      `mirrors_account_id:mirrors_account_id::text&character=eq.${encodeURIComponent(STORY_CHARACTER)}` +
      "&platform=in.(instagram,facebook)&is_active=eq.true",
  );
  return rows.map(({ banned_at, ...a }) => ({ ...a, banned: banned_at !== null }));
}

/**
 * The stories that could belong on a day's To-do for these accounts: every
 * one still open, wherever it was due (carry-over is applied by the board),
 * and every one posted since `from`.
 */
export async function readStoriesForBoard(accountIds: string[], from: Date): Promise<StoryRow[]> {
  if (accountIds.length === 0) return [];
  const inList = `(${accountIds.join(",")})`;
  const [open, done] = await Promise.all([
    sbRest<StoryRow[]>(`${STORY_TABLE}?select=${ROW_COLS}&account_id=in.${inList}&posting_status=eq.queued`),
    sbRest<StoryRow[]>(
      `${STORY_TABLE}?select=${ROW_COLS}&account_id=in.${inList}&posting_status=eq.posted` +
        `&posted_at=gte.${from.toISOString()}`,
    ),
  ]);
  return [...open, ...done];
}

export async function getStory(contentId: string): Promise<StoryRow | null> {
  const rows = await sbRest<StoryRow[]>(
    `${STORY_TABLE}?select=${ROW_COLS}&content_id=eq.${encodeURIComponent(contentId)}&limit=1`,
  );
  return rows[0] ?? null;
}

export class StoryWriteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type StoryAction = "posted" | "skip" | "undo";

/**
 * What a tick does to a story:
 *  - `posted`: posted as a story AND added to the highlights. One tick for
 *    both, because the card asks for both.
 *  - `skip`: it did not go up. It goes back on the shelf for the planner to
 *    give out again, because it was never seen on this account.
 *  - `undo`: a wrong tap on Posted, put back on the list.
 *
 * Each write names the status it expects to find, so two people ticking the
 * same card cannot overwrite each other: the second gets nothing back and is
 * told so.
 */
export async function markStory(
  contentId: string,
  action: StoryAction,
  userEmail: string,
): Promise<StoryRow> {
  const now = new Date().toISOString();
  const from: StoryPostingStatus = action === "undo" ? "posted" : "queued";
  const patch =
    action === "posted"
      ? { posting_status: "posted", posted_at: now, highlight_added: true, done_by: userEmail }
      : action === "undo"
        ? { posting_status: "queued", posted_at: null, highlight_added: false, done_by: null }
        : {
            posting_status: "unplaced",
            account_id: null,
            due_date: null,
            placed_at: null,
            posted_at: null,
            highlight_added: false,
            done_by: null,
          };
  const res = await sbFetch(
    `${STORY_TABLE}?content_id=eq.${encodeURIComponent(contentId)}&posting_status=eq.${from}&select=${ROW_COLS}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ ...patch, updated_at: now }),
    },
  );
  if (!res.ok) throw new StoryWriteError(`Couldn't save that (HTTP ${res.status}). Nothing was changed.`, 502);
  const rows = (await res.json()) as StoryRow[];
  if (rows.length === 0) {
    throw new StoryWriteError("Somebody else has already changed this story.", 409);
  }
  return rows[0]!;
}

export interface StoryInventory {
  /** Accounts that take stories of their own (Facebook twins folded in). */
  accounts: number;
  weeklyDemand: number;
  /** Approved, cleaned items not yet given to an account. */
  stock: number;
  /** Given to an account and not yet posted. */
  queued: number;
  status: ReturnType<typeof storyStatus>;
}

/** Inventory's Story/Highlight line. Never added into the regular totals. */
export function getStoryInventory() {
  return cachedFetcher("story-inventory-v1", TTL.supabase, readStoryInventory, { tags: [INVENTORY_TAG] })();
}

async function readStoryInventory(): Promise<StoryInventory> {
  const [accounts, stock, queued] = await Promise.all([
    readCharacterAccounts(),
    sbRest<{ content_id: string }[]>(
      `${STORY_TABLE}?select=content_id&posting_status=eq.unplaced&scheduler_ready=eq.true` +
        "&review_status=eq.approved&watermark_cleaned=eq.true",
    ),
    sbRest<{ content_id: string }[]>(`${STORY_TABLE}?select=content_id&posting_status=eq.queued`),
  ]);
  const n = storyAccounts(accounts).length;
  const weeklyDemand = n * STORIES_PER_WEEK;
  return {
    accounts: n,
    weeklyDemand,
    stock: stock.length,
    queued: queued.length,
    status: storyStatus(stock.length, weeklyDemand),
  };
}
