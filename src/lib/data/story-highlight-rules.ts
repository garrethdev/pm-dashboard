/**
 * Story/Highlight (Character 6) — the rules, as plain functions so they can be
 * tested without a database. Reading and writing: src/server/story-highlights.ts.
 *
 * A story is an everyday Instagram story each account posts by hand and adds
 * to its highlights. It is NOT a regular post (Garreth, 2026-12-03): it never
 * counts toward the posting caps, the gap between posts or the cadence. It is
 * also NOT mandatory (Garreth, 2026-12-04): stories are placed only while
 * there is stock, and running out is not a shortfall.
 *
 * The rules (handover doc, Garreth 2026-12-03):
 *  - 3 per story account per week, at most one a day, on working days.
 *  - Never the same category twice in a row for one account; three different
 *    categories in a week; the categories rotate week to week.
 *  - Roughly two pictures and one video a week, never three videos.
 *  - Each item is used once across the fleet.
 *  - A Facebook account that cross-posts its Instagram twin is the same
 *    account: it shows the twin's story and is not given one of its own
 *    (Garreth, 2026-12-04: "the way Yurie is currently doing the posts of IG
 *    and FB of the same account").
 */

import { isDayOff } from "@/lib/data/work-week-rules";

export const STORY_CHARACTER = "Character 6";
export const STORIES_PER_WEEK = 3;
/** Never three videos in a week: at most two, and one is preferred. */
export const MAX_VIDEOS_PER_WEEK = 2;
/** How many days ahead each run plans: today and the next two, the same three
 *  days the regular posts are handed out (scheduler 1.4.0), so Yurie can
 *  schedule them in the app ahead of time. */
export const PLAN_DAYS = 3;
/** The hour a story shows against on the To-do. Stories have no slot of their
 *  own; noon keeps them in the middle of the day's posts. */
export const STORY_DUE = "12:00";
export const STORY_LABEL = "Story/Highlight";

/**
 * The highlight each category is filed under. Garreth's groups are Food,
 * Travel, Outfits, Family, Home, Pets and Me (2026-12-03). The library also
 * has selfie, her, scenery and social, which that list does not name: selfies
 * and shots of her go under Me, scenery under Views and social under Friends
 * (Garreth agreed, 2026-12-04).
 */
export const HIGHLIGHT_OF: Record<string, string> = {
  food: "Food",
  travel: "Travel",
  outfit: "Outfits",
  family: "Family",
  home: "Home",
  pet: "Pets",
  her: "Me",
  selfie: "Me",
  scenery: "Views",
  social: "Friends",
};

export function highlightFor(category: string): string {
  return HIGHLIGHT_OF[category] ?? category.charAt(0).toUpperCase() + category.slice(1);
}

export type MediaType = "image" | "video";

export interface StoryAccountRow {
  id: string;
  platform: string | null;
  character: string | null;
  is_active: boolean | null;
  banned: boolean;
  posting_paused: boolean | null;
  delivery_mode: string | null;
  device_id: number | null;
  mirrors_account_id: string | null;
}

/** An account a person can post on today: live, by hand, on a phone, not paused. */
function canPost(a: StoryAccountRow): boolean {
  return (
    a.is_active === true &&
    !a.banned &&
    a.posting_paused !== true &&
    a.delivery_mode === "manual" &&
    a.device_id !== null
  );
}

/**
 * The accounts that get stories of their own: live Character 6 Instagram and
 * Facebook accounts, with a Facebook account that mirrors a story-taking
 * Instagram account folded into it. A Facebook account whose twin is out
 * (paused, banned, retired) stands alone, as it does for regular posts.
 * Computed live every time, never a fixed list.
 */
export function storyAccounts(rows: StoryAccountRow[]): StoryAccountRow[] {
  const eligible = rows.filter(
    (a) => a.character === STORY_CHARACTER && (a.platform === "instagram" || a.platform === "facebook") && canPost(a),
  );
  const instagram = new Set(eligible.filter((a) => a.platform === "instagram").map((a) => a.id));
  return eligible
    .filter((a) => !(a.platform === "facebook" && a.mirrors_account_id && instagram.has(a.mirrors_account_id)))
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
}

/**
 * The Facebook accounts that show a story account's story too: each one that
 * mirrors it and can itself be posted on. Keyed by the story account.
 */
export function mirrorsOf(rows: StoryAccountRow[]): Map<string, StoryAccountRow[]> {
  const out = new Map<string, StoryAccountRow[]>();
  for (const a of rows) {
    if (a.platform !== "facebook" || !a.mirrors_account_id || !canPost(a)) continue;
    const list = out.get(a.mirrors_account_id) ?? [];
    list.push(a);
    out.set(a.mirrors_account_id, list);
  }
  return out;
}

export interface StoryItem {
  contentId: string;
  batch: string;
  code: string;
  mediaType: MediaType;
  category: string;
}

export interface Placement {
  contentId: string;
  accountId: string;
  dueDate: string;
  category: string;
  mediaType: MediaType;
}

/** Calendar date arithmetic on YYYY-MM-DD New York dates. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** The Monday a date's week starts on. Weeks run Monday to Sunday. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** The working days of a date's week, in order. */
export function workingDaysOfWeek(day: string, daysOff: readonly number[]): string[] {
  const start = weekStart(day);
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (!isDayOff(d, daysOff)) out.push(d);
  }
  return out;
}

/**
 * The working days (as positions 0, 1, 2 … in the week's working days) an
 * account takes its stories on: three spread across the week, with the
 * accounts shifted against each other so Yurie's stories are spread too.
 * Six working days give 0, 2, 4 or 1, 3, 5; five give 0, 1, 3 or 1, 2, 4.
 */
export function storyDaysOfWeek(workingDays: number, accountIndex: number): number[] {
  if (workingDays <= STORIES_PER_WEEK) return Array.from({ length: workingDays }, (_, i) => i);
  const shifts = Math.ceil(workingDays / STORIES_PER_WEEK);
  const shift = accountIndex % shifts;
  return Array.from({ length: STORIES_PER_WEEK }, (_, i) => Math.floor((i * workingDays) / STORIES_PER_WEEK) + shift);
}

/**
 * Whether an account gets a story on a day, given what it already has.
 *
 * Only on its own days of the week (storyDaysOfWeek), and never a fourth.
 * There is no catching up: a day missed for want of stock, or a week started
 * on a Friday, is simply missed, because stories are optional (Garreth,
 * 2026-12-04) and a burst of make-up stories would empty the shelf and look
 * less like a real person than a steady three a week.
 */
export function wantsStoryOn(
  accountIndex: number,
  day: string,
  placed: readonly Placement[],
  daysOff: readonly number[],
): boolean {
  if (isDayOff(day, daysOff)) return false;
  if (placed.some((p) => p.dueDate === day)) return false;
  const week = workingDaysOfWeek(day, daysOff);
  const start = weekStart(day);
  const end = addDays(start, 6);
  const thisWeek = placed.filter((p) => p.dueDate >= start && p.dueDate <= end).length;
  if (thisWeek >= STORIES_PER_WEEK) return false;
  return storyDaysOfWeek(week.length, accountIndex).includes(week.indexOf(day));
}

/**
 * The item an account is given on a day, or null when nothing in stock fits.
 *
 *  - Not the category of its story just before or just after that day.
 *  - Not a category it already has that week.
 *  - A video in one of its three weekly places (which one depends on the
 *    account, so they do not all post videos on the same day), otherwise a
 *    picture. If the wanted kind has run out the other is used, but never a
 *    third video in a week.
 *  - Among what is left, the category it has gone longest without, so each
 *    account works through the whole mix week after week. Then the oldest
 *    batch, then the code.
 */
export function pickItem(
  accountIndex: number,
  day: string,
  placed: readonly Placement[],
  stock: readonly StoryItem[],
): StoryItem | null {
  const start = weekStart(day);
  const end = addDays(start, 6);
  const week = placed.filter((p) => p.dueDate >= start && p.dueDate <= end);
  const before = [...placed].filter((p) => p.dueDate < day).sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  const after = [...placed].filter((p) => p.dueDate > day).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  const banned = new Set(week.map((p) => p.category));
  if (before) banned.add(before.category);
  if (after) banned.add(after.category);

  const videos = week.filter((p) => p.mediaType === "video").length;
  const position = week.length; // 0, 1 or 2: which of the week's stories this is
  const videoSlot = accountIndex % STORIES_PER_WEEK;
  const wantVideo = videos === 0 && position >= videoSlot;
  const order: MediaType[] = wantVideo ? ["video", "image"] : ["image", "video"];

  // When the account last had each category: never is longest ago.
  const lastHad = new Map<string, string>();
  for (const p of placed) {
    if (p.dueDate >= day) continue;
    const seen = lastHad.get(p.category);
    if (!seen || p.dueDate > seen) lastHad.set(p.category, p.dueDate);
  }

  for (const kind of order) {
    if (kind === "video" && videos >= MAX_VIDEOS_PER_WEEK) continue;
    const fits = stock.filter((s) => s.mediaType === kind && !banned.has(s.category));
    if (fits.length === 0) continue;
    return [...fits].sort(
      (a, b) =>
        (lastHad.get(a.category) ?? "").localeCompare(lastHad.get(b.category) ?? "") ||
        a.batch.localeCompare(b.batch) ||
        a.code.localeCompare(b.code, "en", { numeric: true }),
    )[0]!;
  }
  return null;
}

export interface PlanResult {
  placements: Placement[];
  /** Account-days that wanted a story and found nothing in stock that fits. */
  unfilled: { accountId: string; dueDate: string }[];
}

/**
 * Plan the given days for every story account.
 *
 * Day by day, and within a day the accounts take turns starting from a
 * different one each day, so when stock is short no account is always the
 * one left out. Every pick comes out of `stock` at once, so no item goes to
 * two accounts.
 */
export function planStories(input: {
  accounts: readonly { id: string }[];
  days: readonly string[];
  existing: readonly Placement[];
  stock: readonly StoryItem[];
  daysOff: readonly number[];
}): PlanResult {
  const shelf = [...input.stock];
  const byAccount = new Map<string, Placement[]>();
  for (const a of input.accounts) byAccount.set(a.id, []);
  for (const p of input.existing) byAccount.get(p.accountId)?.push(p);

  const placements: Placement[] = [];
  const unfilled: PlanResult["unfilled"] = [];
  input.days.forEach((day, dayNo) => {
    const n = input.accounts.length;
    for (let turn = 0; turn < n; turn++) {
      const index = (turn + dayNo) % n;
      const account = input.accounts[index]!;
      const mine = byAccount.get(account.id)!;
      if (!wantsStoryOn(index, day, mine, input.daysOff)) continue;
      const item = pickItem(index, day, mine, shelf);
      if (!item) {
        unfilled.push({ accountId: account.id, dueDate: day });
        continue;
      }
      shelf.splice(shelf.indexOf(item), 1);
      const placed: Placement = {
        contentId: item.contentId,
        accountId: account.id,
        dueDate: day,
        category: item.category,
        mediaType: item.mediaType,
      };
      mine.push(placed);
      placements.push(placed);
    }
  });
  return { placements, unfilled };
}

/** Days off do not count: the days to plan from `today`, working days only. */
export function daysToPlan(today: string, daysOff: readonly number[], count = PLAN_DAYS): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDays(today, i);
    if (!isDayOff(d, daysOff)) out.push(d);
  }
  return out;
}

/**
 * Inventory's line for stories: weekly demand is the story accounts times
 * three, supply is the stock not yet placed. Kept out of every regular total.
 */
export function storyStatus(stock: number, weeklyDemand: number): "EMPTY" | "CRITICAL" | "low" | "ok" {
  if (stock === 0) return "EMPTY";
  if (weeklyDemand === 0) return "ok";
  const days = stock / (weeklyDemand / 7);
  // The same lines as the regular rows (scheduler_production_order_fleet).
  if (days < 7) return "CRITICAL";
  if (days < 14) return "low";
  return "ok";
}
