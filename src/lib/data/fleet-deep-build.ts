import {
  DEEP_DAYS,
  ESTIMATED,
  MIN_VIEWS_TO_RANK,
  READING_COLUMNS,
  WHOLE_AUDIENCE_DAYS,
  audience,
  averageNamed,
  familyLabel,
  fetchTags,
  join,
  mean,
  median,
  postColumns,
  toDeepPost,
  toDeepReading,
  toWholeAudience,
  watching,
  withWholeAudience,
  type DeepPost,
  type DeepReading,
  type DeepTag,
  type Joined,
  type RawPost,
  type RawReading,
  type RawWholeAudience,
  type WholeAudience,
} from "@/lib/data/account-deep-build";
import type { Audience, Estimated } from "@/lib/data/account-deep";
import { ANALYTICS_TAG, TTL, cachedFetcher, type Cached } from "@/lib/data/cache";
import { ENOUGH_POSTS, type FleetDeep, type FleetDeepSlices, type FleetForYou, type FleetHookGroup, type FleetHookPost, type FleetWatchingRow, type SharedHookRow } from "@/lib/data/fleet-deep";
import { sbRestAll } from "@/lib/data/supabase";
import { deliveryModeOfFleet, type Fleet } from "@/lib/fleet";
import { PLATFORMS, handleLabel, perfTable, type AnalyticsPlatform } from "@/lib/platform";

/**
 * DA-10, the real numbers behind the main Analytics page's Deep side: the
 * account pages' own data (account-deep-build.ts), over every account of the
 * fleet, for the last DEEP_DAYS days. `buildFleetDeep` is pure and tested.
 *
 * Averages count every read post once, whichever account it is on; the
 * audience counts every account once. Empty is not 0.
 */

/** One post, with whose it is and what kind of content it is. */
export interface FleetPost extends DeepPost {
  platform: AnalyticsPlatform;
  /** The account's username, the key; `accountLabel` is what people read. */
  account: string;
  accountLabel: string;
  /** Display names; null when the post is not linked to a piece of content. */
  contentType: string | null;
  character: string | null;
}

export interface FleetWholeAudience extends WholeAudience {
  platform: AnalyticsPlatform;
  account: string;
}

/** The AI's own list of hook types, the only names that mean the same in every lane (DA-10). */
const SHARED_FAMILIES = new Set(["question", "surprising fact", "personal story", "relatable", "progress", "talking to", "curiosity gap"]);

/** How many hooks the best and worst lists hold. */
const LIST = 5;

type Row = Joined<FleetPost>;

// ---------------------------------------------------------------------------
// The apps' names for the same thing, made one, so they can be averaged
// ---------------------------------------------------------------------------

type Named = Record<string, number> | null;

function rename(d: Named, to: (name: string) => string | null): Named {
  if (!d) return null;
  const out: Record<string, number> = {};
  for (const [name, pct] of Object.entries(d)) {
    const n = to(name);
    if (n) out[n] = (out[n] ?? 0) + pct;
  }
  return out;
}

const SOURCE_NAMES: Record<string, string> = { "Personal profile": "Profile", "Your profile": "Profile", "Reels tab": "Reels" };
const GENDER_NAMES: Record<string, string> = { Female: "Women", Male: "Men" };

/** "Other" is dropped: Facebook alone prints it, for what the others leave unsaid. */
const ageName = (n: string) => (n === "Other" ? null : n.replace(/\s*-\s*/g, "-"));
const countryName = (n: string) => (n === "Other" ? null : n.replace(/\s*\([A-Z]{2}\)$/, ""));
const genderName = (n: string) => GENDER_NAMES[n] ?? n;

function plainNames<T extends { age: Named; country: Named; gender: Named }>(a: T): T {
  return { ...a, age: rename(a.age, ageName), country: rename(a.country, countryName), gender: rename(a.gender, genderName) };
}

function plainReading(r: DeepReading): DeepReading {
  const a = plainNames({ age: r.audienceAge, country: r.audienceCountry, gender: r.audienceGender });
  return { ...r, audienceAge: a.age, audienceCountry: a.country, audienceGender: a.gender, trafficSources: rename(r.trafficSources, (n) => SOURCE_NAMES[n] ?? n) };
}

// ---------------------------------------------------------------------------
// The build
// ---------------------------------------------------------------------------

function group<T>(rows: T[], key: (r: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === null) continue;
    const have = out.get(k);
    if (have) have.push(r);
    else out.set(k, [r]);
  }
  return out;
}

const accountKey = (r: { platform: string; account: string }) => `${r.platform}|${r.account.toLowerCase()}`;
const familyOf = (r: Row) => {
  const f = r.tag?.hookFamily ?? r.tag?.hookType ?? null;
  return f ? familyLabel(f) : null;
};
const byNumber = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

function byContentType(rows: Row[]): FleetWatchingRow[] {
  const read = rows.filter((r) => r.reading !== null);
  return [...group(read, (r) => r.post.contentType)]
    .map(([contentType, g]): FleetWatchingRow => {
      const w = watching(g)!;
      return { contentType, character: g[0]!.post.character ?? "", readPosts: w.readPosts, avgWatchSec: w.avgWatchSec, watchedFullPct: w.watchedFullPct, heldPct: w.heldPct, dropOffSec: w.dropOffSec };
    })
    .sort((a, b) => Number(b.readPosts >= ENOUGH_POSTS) - Number(a.readPosts >= ENOUGH_POSTS) || byNumber(a.heldPct, b.heldPct) || b.readPosts - a.readPosts);
}

/** Each account's audience as its own Deep page shows it, then the average of the accounts. */
function fleetAudience(rows: Row[], whole: FleetWholeAudience[], now: Date): { audience: Audience | null; accounts: number } {
  const rowsOf = group(rows, (r) => accountKey(r.post));
  const wholeOf = group(whole, accountKey);
  const each = [...new Set([...rowsOf.keys(), ...wholeOf.keys()])]
    .map((k) => withWholeAudience(audience(rowsOf.get(k) ?? []), (wholeOf.get(k) ?? []).map(plainNames), now))
    .filter((a): a is Audience => a !== null);
  if (!each.length) return { audience: null, accounts: 0 };
  const dict = (items: { name: string; pct: number }[]): Named => (items.length ? Object.fromEntries(items.map((i) => [i.name, i.pct])) : null);
  // TikTok's oldest group is 55+; the other apps split it in two.
  const fold = each.some((a) => a.age.some((i) => i.name === "55+"));
  const ages = each.map((a) => rename(dict(a.age), (n) => (fold && (n === "55-64" || n === "65+") ? "55+" : n)));
  return {
    accounts: each.length,
    audience: {
      readPosts: each.reduce((n, a) => n + a.readPosts, 0),
      followersPct: mean(each.map((a) => a.followersPct)),
      // TikTok's alone, so beside another app's accounts it would speak for the fleet.
      newViewersPct: each.every((a) => a.newViewersPct !== null) ? mean(each.map((a) => a.newViewersPct)) : null,
      age: averageNamed(ages).sort((a, b) => a.name.localeCompare(b.name)),
      country: averageNamed(each.map((a) => dict(a.country)), 5),
      gender: averageNamed(each.map((a) => dict(a.gender))),
    },
  };
}

function forYou(rows: Row[]): FleetForYou | null {
  const judged = rows.filter((r) => r.post.platform === "tiktok" && typeof r.reading?.fypRestricted === "boolean");
  if (!judged.length) return null;
  const isHeld = (r: Row) => r.reading?.fypRestricted === true;
  return {
    videosRead: judged.length,
    held: judged.filter(isHeld).length,
    byAccount: [...group(judged, (r) => r.post.accountLabel)]
      .map(([account, g]) => ({ account, held: g.filter(isHeld).length, videosRead: g.length }))
      .sort((a, b) => b.held - a.held || b.videosRead - a.videosRead),
  };
}

function hooksByContentType(rows: Row[]): FleetHookGroup[] {
  const tagged = rows.filter((r) => familyOf(r) !== null);
  return [...group(tagged, (r) => r.post.contentType)]
    .map(([contentType, g]): FleetHookGroup => ({
      contentType,
      character: g[0]!.post.character ?? "",
      taggedPosts: g.length,
      rows: [...group(g, familyOf)]
        .map(([family, f]) => ({
          family,
          posts: f.length,
          medianViews: median(f.map((r) => r.post.views)),
          heldPct: mean(f.map((r) => r.held)),
        }))
        .sort((a, b) => Number(b.posts >= ENOUGH_POSTS) - Number(a.posts >= ENOUGH_POSTS) || byNumber(a.medianViews, b.medianViews) || b.posts - a.posts),
    }))
    .sort((a, b) => b.taggedPosts - a.taggedPosts);
}

function sharedHooks(rows: Row[]): SharedHookRow[] {
  return [...group(rows, familyOf)]
    .filter(([family]) => SHARED_FAMILIES.has(family))
    .map(([family, g]) => ({
      family,
      posts: g.length,
      contentTypes: new Set(g.map((r) => r.post.contentType).filter(Boolean)).size,
      medianViews: median(g.map((r) => r.post.views)),
      heldPct: mean(g.map((r) => r.held)),
    }))
    .sort((a, b) => byNumber(a.medianViews, b.medianViews) || b.posts - a.posts);
}

function bestAndWorst(rows: Row[]): { best: FleetHookPost[]; worst: FleetHookPost[] } {
  const scored = rows.filter((r) => r.held !== null && (r.post.views ?? 0) >= MIN_VIEWS_TO_RANK && r.tag?.hookText).sort((a, b) => (b.held as number) - (a.held as number));
  const toPost = (r: Row): FleetHookPost => ({
    postUrl: r.post.postUrl,
    hookText: r.tag!.hookText!.trim(),
    family: familyOf(r) ?? "untagged",
    account: r.post.accountLabel,
    contentType: r.post.contentType ?? "Unknown",
    postedAt: r.post.postedAt,
    views: r.post.views,
    heldPct: r.held,
  });
  // Never the same post on both sides.
  const n = scored.length;
  if (n < 2) return { best: [], worst: [] };
  return {
    best: scored.slice(0, Math.min(LIST, Math.ceil(n / 2))).map(toPost),
    worst: scored.slice(n - Math.min(LIST, Math.floor(n / 2))).reverse().map(toPost),
  };
}

export function buildFleetDeep(posts: FleetPost[], tags: DeepTag[], readings: DeepReading[], whole: FleetWholeAudience[], now = new Date()): FleetDeep {
  const plain = readings.map(plainReading);
  const rows = PLATFORMS.flatMap((p) => join(posts.filter((x) => x.platform === p), tags, plain, p));
  const read = rows.filter((r) => r.reading !== null);
  const platformsRead = [...new Set(read.map((r) => r.post.platform))];
  const estimated: Estimated = {
    avgWatchSec: platformsRead.some((p) => ESTIMATED[p].avgWatchSec),
    watchedFullPct: platformsRead.some((p) => ESTIMATED[p].watchedFullPct),
    dropOffSec: platformsRead.some((p) => ESTIMATED[p].dropOffSec),
  };
  const sources = read.map((r) => r.reading!.trafficSources).filter((s) => s && Object.keys(s).length > 0);
  const dates = (read.length ? read.map((r) => r.reading!.readAt) : posts.map((p) => p.postedAt)).map((d) => Date.parse(d)).filter(Number.isFinite);
  const w = watching(rows);
  const who = fleetAudience(rows, whole, now);
  return {
    asOf: new Date(dates.length ? Math.max(...dates) : now.getTime()).toISOString(),
    totalPosts: posts.length,
    taggedPosts: rows.filter((r) => r.tag !== null).length,
    readPosts: read.length,
    accountsRead: new Set(read.map((r) => accountKey(r.post))).size,
    estimated,
    watching: w ? { ...w, byContentType: byContentType(rows) } : null,
    sources: sources.length ? { readPosts: sources.length, items: averageNamed(sources, 6) } : null,
    audience: who.audience,
    audienceAccounts: who.accounts,
    forYou: forYou(rows),
    hooksByContentType: hooksByContentType(rows),
    sharedHooks: sharedHooks(rows),
    ...bestAndWorst(rows),
  };
}

// ---------------------------------------------------------------------------
// The fetch
// ---------------------------------------------------------------------------

/** content_id → content type, for every piece a post is linked to, tagged yet or not. */
async function fetchContentTypes(contentIds: (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(contentIds.filter((id): id is string => !!id))];
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const list = ids.slice(i, i + 100).map((id) => `"${id.replace(/"/g, "")}"`).join(",");
    const rows = await sbRestAll<{ content_id: string; content_type: string }>(`unified_posts?select=content_id,content_type&content_id=in.(${encodeURIComponent(list)})&order=content_id`);
    for (const r of rows) out.set(r.content_id, r.content_type);
  }
  return out;
}

async function fetchFleetDeep(fleet: Fleet): Promise<FleetDeepSlices> {
  const now = new Date();
  const since = encodeURIComponent(new Date(now.getTime() - DEEP_DAYS * 86_400_000).toISOString());
  const wholeSince = encodeURIComponent(new Date(now.getTime() - WHOLE_AUDIENCE_DAYS * 86_400_000).toISOString());
  const [accounts, lanes, rawReadings, rawWhole, ...rawPosts] = await Promise.all([
    sbRestAll<{ username: string; platform: AnalyticsPlatform; display_name: string | null }>(
      `accounts?select=username,platform,display_name&username=not.is.null&delivery_mode=eq.${deliveryModeOfFleet(fleet)}&order=id`,
    ),
    sbRestAll<{ content_type: string; display_name: string | null; character: string | null }>("content_type_registry?select=content_type,display_name,character&order=content_type"),
    sbRestAll<RawReading>(`post_screen_readings?select=${READING_COLUMNS}&post_url=not.is.null&read_at=gte.${since}&order=read_at.desc,id.desc`),
    sbRestAll<RawWholeAudience & { platform: AnalyticsPlatform; account: string }>(
      `audience_readings?select=id,platform,account,source,read_at,timeframe,people,gender,age,country,gap&read_at=gte.${wholeSince}&order=read_at.desc,id.desc`,
    ),
    ...PLATFORMS.map((p) => sbRestAll<RawPost & { account: string }>(`${perfTable(p)}?select=account,${postColumns(p)}&posted_at=gte.${since}&order=posted_at.desc,post_id`)),
  ]);

  const accountOf = new Map(accounts.map((a) => [accountKey({ platform: a.platform, account: a.username }), a]));
  const inFleet = PLATFORMS.flatMap((platform, i) =>
    (rawPosts[i] ?? []).flatMap((raw) => {
      const account = accountOf.get(accountKey({ platform, account: raw.account }));
      return account ? [{ raw, platform, account }] : [];
    }),
  );
  const contentIds = inFleet.map((p) => p.raw.carousel_id);
  const [tags, typeOf] = await Promise.all([fetchTags(contentIds), fetchContentTypes(contentIds)]);
  const laneOf = new Map(lanes.map((l) => [l.content_type, l]));

  const posts = inFleet.map(({ raw, platform, account }): FleetPost => {
    const type = raw.carousel_id ? (typeOf.get(raw.carousel_id) ?? null) : null;
    const lane = type ? laneOf.get(type) : undefined;
    return {
      ...toDeepPost(raw),
      platform,
      account: account.username,
      accountLabel: handleLabel(platform, account.username, account.display_name) ?? account.username,
      contentType: type ? (lane?.display_name ?? type) : null,
      character: lane?.character ?? null,
    };
  });
  const readings = rawReadings.map(toDeepReading);
  const whole = rawWhole.filter((w) => accountOf.has(accountKey(w))).map((w): FleetWholeAudience => ({ ...toWholeAudience(w), platform: w.platform, account: w.account }));
  const slice = (p: AnalyticsPlatform) => buildFleetDeep(posts.filter((x) => x.platform === p), tags, readings, whole.filter((x) => x.platform === p), now);
  return { all: buildFleetDeep(posts, tags, readings, whole, now), tiktok: slice("tiktok"), instagram: slice("instagram"), facebook: slice("facebook") };
}

/** Carries the Analytics page's tag, so its Refresh button reaches this too. */
export function getFleetDeep(fleet: Fleet): Promise<Cached<FleetDeepSlices>> {
  return cachedFetcher(`fleet-deep-v1:${fleet}`, TTL.supabase, () => fetchFleetDeep(fleet), { tags: [ANALYTICS_TAG] })();
}
