import { revalidateTag } from "next/cache";
import { INVENTORY_TAG, TODO_TAG } from "@/lib/data/cache";
import { sbRestAll } from "@/lib/data/supabase";
import { sbFetch } from "@/lib/data/warmup-sessions";
import { getDaysOff, etDay, workingDaysBetween } from "@/lib/data/work-week";
import { CARRY_OVER_DAYS } from "@/lib/data/todo";
import { STORY_TABLE, readCharacterAccounts } from "@/lib/data/story-highlights";
import {
  daysToPlan,
  planStories,
  storyAccounts,
  type MediaType,
  type Placement,
  type StoryItem,
} from "@/lib/data/story-highlight-rules";

/**
 * The Story/Highlight planner (Character 6), run daily by the schedule in
 * vercel.json just after the regular hand-out, and by hand with `?dry=1` to
 * see what it would do. Rules: src/lib/data/story-highlight-rules.ts.
 *
 * Separate from the Smart Scheduler on purpose (Garreth, 2026-12-04): it never
 * reads or writes the regular plan, so stories cannot touch the posting caps,
 * the gap between posts or the cadence. And it is not mandatory: it places
 * what the stock allows and says nothing when it runs out.
 *
 * Each run, in order:
 *  1. Expire: a story still not ticked after the carry-over days is taken off
 *     the To-do and NOT put back on the shelf. It may have gone up without a
 *     tick, and an item must never appear on two accounts.
 *  2. Release: a story planned for a later day on an account that can no
 *     longer take one (paused, banned, retired, off its phone) goes back on
 *     the shelf. Nobody has seen it yet.
 *  3. Plan today and the next two working days for every story account.
 */

interface PlacedRow {
  content_id: string;
  batch: string;
  code: string;
  account_id: string;
  due_date: string;
  category: string;
  media_type: MediaType;
  posting_status: "queued" | "posted" | "expired";
}

export interface StoryPlanReport {
  dry: boolean;
  today: string;
  days: string[];
  storyAccounts: number;
  expired: string[];
  released: string[];
  placed: Placement[];
  /** Account-days with nothing in stock that fits. Not an error: stories are optional. */
  unfilled: { accountId: string; dueDate: string }[];
  stockBefore: number;
  stockAfter: number;
}

async function patch(path: string, body: Record<string, unknown>): Promise<number> {
  const res = await sbFetch(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ ...body, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`story planner write failed (HTTP ${res.status}): ${await res.text().catch(() => "")}`);
  return ((await res.json()) as unknown[]).length;
}

export async function runStoryPlanner(opts: { dry?: boolean; now?: Date } = {}): Promise<StoryPlanReport> {
  const dry = opts.dry === true;
  const now = opts.now ?? new Date();
  const today = etDay(now);

  const [daysOff, accountRows, placedRows, stockRows] = await Promise.all([
    getDaysOff(),
    readCharacterAccounts(),
    sbRestAll<PlacedRow>(
      `${STORY_TABLE}?select=content_id,batch,code,account_id:account_id::text,due_date,category,media_type,posting_status` +
        "&posting_status=in.(queued,posted,expired)&order=content_id.asc",
    ),
    sbRestAll<{ content_id: string; batch: string; code: string; media_type: MediaType; category: string }>(
      `${STORY_TABLE}?select=content_id,batch,code,media_type,category&posting_status=eq.unplaced` +
        "&scheduler_ready=eq.true&review_status=eq.approved&watermark_cleaned=eq.true&order=content_id.asc",
    ),
  ]);

  const accounts = storyAccounts(accountRows);
  const taking = new Set(accounts.map((a) => a.id));

  // 1. Expire what carried over too long.
  const expired = placedRows
    .filter(
      (r) =>
        r.posting_status === "queued" &&
        r.due_date < today &&
        workingDaysBetween(r.due_date, today, daysOff) > CARRY_OVER_DAYS,
    )
    .map((r) => r.content_id);

  // 2. Release later days of accounts that can no longer take a story.
  const released = placedRows
    .filter((r) => r.posting_status === "queued" && r.due_date > today && !taking.has(r.account_id))
    .map((r) => r.content_id);

  const releasedSet = new Set(released);
  const toItem = (r: { content_id: string; batch: string; code: string; media_type: MediaType; category: string }): StoryItem => ({
    contentId: r.content_id,
    batch: r.batch,
    code: r.code,
    mediaType: r.media_type,
    category: r.category,
  });
  const stock: StoryItem[] = [...stockRows.map(toItem), ...placedRows.filter((r) => releasedSet.has(r.content_id)).map(toItem)];

  // Everything an account has had, posted, waiting or expired, is its
  // history: an expired story may well have gone up.
  const existing: Placement[] = placedRows
    .filter((r) => !releasedSet.has(r.content_id))
    .map((r) => ({
      contentId: r.content_id,
      accountId: r.account_id,
      dueDate: r.due_date,
      category: r.category,
      mediaType: r.media_type,
    }));

  const days = daysToPlan(today, daysOff);
  const plan = planStories({ accounts, days, existing, stock, daysOff });

  const report: StoryPlanReport = {
    dry,
    today,
    days,
    storyAccounts: accounts.length,
    expired,
    released,
    placed: plan.placements,
    unfilled: plan.unfilled,
    stockBefore: stock.length,
    stockAfter: stock.length - plan.placements.length,
  };
  if (dry) return report;

  const inList = (ids: string[]) => `(${ids.map((id) => `"${id}"`).join(",")})`;
  if (expired.length > 0) {
    await patch(`${STORY_TABLE}?content_id=in.${encodeURIComponent(inList(expired))}&posting_status=eq.queued`, {
      posting_status: "expired",
    });
  }
  if (released.length > 0) {
    await patch(`${STORY_TABLE}?content_id=in.${encodeURIComponent(inList(released))}&posting_status=eq.queued`, {
      posting_status: "unplaced",
      account_id: null,
      due_date: null,
      placed_at: null,
    });
  }

  // One write per story, each only if the item is still on the shelf, so a
  // second run at the same moment cannot give one item to two accounts. The
  // one-a-day index refuses a second story on the same account and day.
  const placed: Placement[] = [];
  const placedAt = new Date().toISOString();
  for (const p of plan.placements) {
    try {
      const n = await patch(
        `${STORY_TABLE}?content_id=eq.${encodeURIComponent(p.contentId)}&posting_status=eq.unplaced`,
        { posting_status: "queued", account_id: p.accountId, due_date: p.dueDate, placed_at: placedAt },
      );
      if (n > 0) placed.push(p);
    } catch (err) {
      console.error("[story-highlights] placement refused", p, err);
    }
  }

  revalidateTag(TODO_TAG, { expire: 0 });
  revalidateTag(INVENTORY_TAG, { expire: 0 });
  return { ...report, placed, stockAfter: stock.length - placed.length };
}
