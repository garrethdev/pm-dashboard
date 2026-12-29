import { nyDay } from "@/lib/data/comment-strategy";
import { sbRest } from "@/lib/data/supabase";

/**
 * This week's bought comments against the target (2026-12-29), for the tiles
 * on top of the Comment Strategy page. Every order counts, whether it came
 * from a pick or was bought by hand on the Comment Generator. The target is
 * also the most posts the first-hour check may pick in a week. A week is Sunday
 * to Saturday in New York, like Posting on the dashboard; the database counts
 * the same one (`comment_week`).
 */
export interface CommentWeek {
  posts: number;
  comments: number;
  spent: number;
}

export interface CommentTarget {
  posts: number;
  budget: number;
}

/** At most 10 posts are picked on one day, so a week cannot hold more. */
export const MAX_TARGET_POSTS = 70;
export const MAX_WEEKLY_BUDGET = 1000;
/** What SocialFlared has charged for one premium Instagram comment on every order so far. */
const PRICE_PER_COMMENT = 0.399;

/** The target as it may be saved, or null when either number is out of range. */
export function parseCommentTarget(posts: unknown, budget: unknown): CommentTarget | null {
  if (typeof posts !== "number" || !Number.isInteger(posts) || posts < 1 || posts > MAX_TARGET_POSTS) return null;
  if (typeof budget !== "number" || !Number.isInteger(budget) || budget < 1 || budget > MAX_WEEKLY_BUDGET) return null;
  return { posts, budget };
}

/** How many posts a weekly budget pays for. */
export function postsCovered(budget: number, commentsPerPost: number): number {
  return Math.floor((budget + 0.005) / (Math.round(PRICE_PER_COMMENT * commentsPerPost * 100) / 100));
}

export function sumWeek(rows: { order_cost: string | number | null; order_quantity: number | null; ordered_at: string }[], now = new Date()): CommentWeek {
  const noon = new Date(`${nyDay(now.toISOString())}T12:00:00Z`);
  const sunday = new Date(noon.getTime() - noon.getUTCDay() * 86_400_000).toISOString().slice(0, 10);
  const week = rows.filter((r) => nyDay(r.ordered_at) >= sunday);
  return {
    posts: week.length,
    comments: week.reduce((sum, r) => sum + (r.order_quantity ?? 0), 0),
    spent: Math.round(week.reduce((sum, r) => sum + Number(r.order_cost ?? 0), 0) * 100) / 100,
  };
}

export async function getCommentWeek(now = new Date()): Promise<CommentWeek> {
  const rows = await sbRest<{ order_cost: string | number | null; order_quantity: number | null; ordered_at: string }[]>(
    `comment_sets?select=order_cost,order_quantity,ordered_at&order_status=eq.placed&ordered_at=gte.${new Date(now.getTime() - 8 * 86_400_000).toISOString()}&limit=1000`,
  );
  return sumWeek(rows, now);
}
