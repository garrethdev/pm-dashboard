/**
 * "To produce" on the What to make next card, as a plain function so it can
 * be tested without a page.
 *
 * A new content type has a priority week: for 7 days the Smart Scheduler keeps
 * one post in every three of each account for new types, and the other lanes get
 * less until it ends (since 2026-12-23; before, new types took every post Story
 * Wall left). Proven winners go ahead of the rest all the time. So a row can
 * carry two rates:
 * `weeklyDemand`, which holds for `currentRateDays` more days, and
 * `normalWeeklyDemand`, which applies after. With no priority week running,
 * `currentRateDays` is null and this is the old `weekly x days/7 - pool`.
 *
 * Mirrors produce_to_reach_21d in scheduler_production_order_fleet, which is
 * this at 21 days.
 */
export function toProduce(
  row: {
    weeklyDemand: number;
    normalWeeklyDemand: number;
    currentRateDays: number | null;
    usablePool: number;
  },
  days: number,
  /** Extra posts this lane must cover, e.g. its share of planned new accounts. */
  extra = 0,
): number {
  const atCurrent = Math.min(days, row.currentRateDays ?? days);
  const atNormal = Math.max(0, days - atCurrent);
  // Ready posts count against the new accounts' share too: a lane with spare
  // stock does not need more made for them.
  const need = (row.weeklyDemand * atCurrent + row.normalWeeklyDemand * atNormal) / 7 + extra;
  // Rounded to six places before the ceiling, so floating-point noise such as
  // 25.000000000000004 does not add one.
  return Math.max(0, Math.ceil(Math.round((need - row.usablePool) * 1e6) / 1e6));
}

/**
 * A planned new account, as today's newest Character 6 accounts are set up
 * (Garreth, 2026-12-02: "like our newest accounts"). The scheduler gives an
 * account nothing until it is 9 days old (v_scheduler_account_config_all,
 * "ramp: under 9 days old"); after that, the newest accounts are set to 3 posts
 * a week (the two 11-day-old ones on 2026-12-02). The ramp's 1 a day and
 * 2 a day are ceilings above that, so they never bind.
 */
export const NEW_ACCOUNT_FIRST_POST_DAY = 9;
export const NEW_ACCOUNT_POSTS_PER_WEEK = 3;

/**
 * Posts that `accounts` new accounts, made today, will ask for within the
 * next `days` days.
 */
export function newAccountPosts(accounts: number, days: number): number {
  const postingDays = Math.max(0, days - NEW_ACCOUNT_FIRST_POST_DAY);
  return (accounts * NEW_ACCOUNT_POSTS_PER_WEEK * postingDays) / 7;
}

/**
 * Shares `total` between a character's lanes the way the scheduler shares an
 * account's posts: in proportion to each lane's usual weekly demand, so a lane
 * the accounts do not post gets none. Evenly if none of them has any demand.
 */
export function shareByDemand<T extends { normalWeeklyDemand: number }>(
  rows: T[],
  total: number,
): Map<T, number> {
  const sum = rows.reduce((acc, r) => acc + Math.max(0, r.normalWeeklyDemand), 0);
  return new Map(
    rows.map((r) => [
      r,
      sum > 0 ? (total * Math.max(0, r.normalWeeklyDemand)) / sum : rows.length ? total / rows.length : 0,
    ]),
  );
}

/**
 * The hover text on a new content type's "New" pill (the pill itself just says
 * "New", Garreth 2026-11-26): when its priority week ends, or that it starts
 * with its first post.
 */
export function newTypeDetail(priorityUntil: string | null): string {
  if (!priorityUntil) return "Gets a set share of every account's posts for 7 days, starting with its first post";
  const d = new Date(`${priorityUntil}T00:00:00Z`);
  return `Gets a set share of every account's posts until ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
}
