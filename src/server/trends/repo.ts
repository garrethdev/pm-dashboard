/**
 * The Trends page's reads and writes: the reference library's carousels,
 * what one person has seen, saved and voted, the study digests and the
 * knowledge base.
 */
import { dbCount, dbDelete, dbGet, dbGetAll, dbInsert, dbPatch, enc } from "@/server/carousel/repo/db";
import { displayUrl } from "@/server/carousel/media";
import { fallback } from "@/server/carousel/log";
import type { Digest, HandlerPickInfo, KnowledgeRule, Reference, ReferenceAnalysis } from "@/server/carousel/repo/types";

interface RefRow {
  id: number;
  platform: string;
  creator_handle: string | null;
  hook_text: string | null;
  source_url: string | null;
  thumbnail_url: string | null;
  views: number | null;
  likes: number | null;
  saves: number | null;
  total_score: number | string | null;
  views_normalized: number | string | null;
  published_at: string | null;
  created_at: string | null;
  niche_tags: string[] | null;
  hook_type: string | null;
  trending_at: string | null;
}

interface BeatRow {
  source_reference_id: number;
  position: number;
  visible_copy: string | null;
  visual_description: string | null;
  narrative_role: string | null;
}

interface AnalysisRow {
  source_reference_id: number;
  analysis_version: string;
  inspection_status: string | null;
  topic: string | null;
  angle: string | null;
  hook_family: string | null;
  emotional_tone: string | null;
  visual_style: string | null;
  opener_treatment: string | null;
  proof_placement: string | null;
  cta_structure: string | null;
  observed: Record<string, unknown> | null;
  inferred: Record<string, unknown> | null;
  updated_at: string;
}

const REF_COLS = "id,platform,creator_handle,hook_text,source_url,thumbnail_url,views,likes,saves,total_score,views_normalized,published_at,created_at,niche_tags,hook_type,trending_at";
const PAGE = 20;

async function beatsFor(ids: number[]): Promise<Map<number, BeatRow[]>> {
  const map = new Map<number, BeatRow[]>();
  if (!ids.length) return map;
  const rows = await dbGetAll<BeatRow>(`reference_beats?select=source_reference_id,position,visible_copy,visual_description,narrative_role&kind=eq.slide&source_reference_id=in.(${ids.join(",")})&order=position.asc`);
  for (const r of rows) map.set(r.source_reference_id, [...(map.get(r.source_reference_id) ?? []), r]);
  return map;
}

/** The slides' images live in the analysis's media inventory; beats carry the words. */
function mediaOf(a: AnalysisRow | undefined): (string | null)[] {
  const inv = (a?.observed?.media_inventory as { position: number; image_url: string }[] | undefined) ?? [];
  return [...inv].sort((x, y) => x.position - y.position).map((m) => displayUrl(m.image_url));
}

/**
 * Where a carousel's slide pictures can be found, best first:
 *
 * 1. our own copy in `reference_slide_images`, which does not expire and
 *    does not depend on anybody else's storage (position 0 is the cover);
 * 2. the analysis's media inventory (the Sep 8 to 12 intake wrote one);
 * 3. the evidence row's media list, which is all the intake since Sep 12
 *    keeps, on Virlo's storage or on TikTok's signed links.
 *
 * Until 2026-09-29 only the first was read, so every carousel brought in
 * since Sep 12 showed its cover and then "Image gone" for each slide after
 * it, whether or not the pictures were still there.
 */
async function picturesFor(ids: number[]): Promise<{ ours: Map<number, Map<number, string>>; evidence: Map<number, (string | null)[]> }> {
  const ours = new Map<number, Map<number, string>>();
  const evidence = new Map<number, (string | null)[]>();
  if (!ids.length) return { ours, evidence };
  const list = ids.join(",");
  const [copies, rows] = await Promise.all([
    dbGetAll<{ reference_id: number; position: number; url: string }>(`reference_slide_images?select=reference_id,position,url&reference_id=in.(${list})`).catch(fallback("slide copies", [])),
    dbGetAll<{ source_reference_id: number; media_urls: string[] | null }>(`source_discovery_evidence?select=source_reference_id,media_urls&source_reference_id=in.(${list})`).catch(fallback("evidence media", [])),
  ]);
  for (const c of copies) {
    if (!ours.has(c.reference_id)) ours.set(c.reference_id, new Map());
    ours.get(c.reference_id)!.set(c.position, c.url);
  }
  for (const r of rows) if (Array.isArray(r.media_urls) && r.media_urls.length && !evidence.has(r.source_reference_id)) evidence.set(r.source_reference_id, r.media_urls.map((u) => displayUrl(u)));
  return { ours, evidence };
}

async function analysesFor(ids: number[]): Promise<Map<number, AnalysisRow>> {
  const map = new Map<number, AnalysisRow>();
  if (!ids.length) return map;
  const rows = await dbGetAll<AnalysisRow>(`reference_analysis?select=source_reference_id,analysis_version,inspection_status,topic,angle,hook_family,emotional_tone,visual_style,opener_treatment,proof_placement,cta_structure,observed,inferred,updated_at&source_reference_id=in.(${ids.join(",")})`);
  // Prefer the fuller run when a carousel was read twice.
  const rank = (v: string) => (v === "perez-slides-v1" ? 2 : v === "phase0-multiformat-v1" || v === "phase0-multiformat-v2" ? 1 : 0);
  for (const r of rows) {
    const cur = map.get(r.source_reference_id);
    if (!cur || rank(r.analysis_version) > rank(cur.analysis_version)) map.set(r.source_reference_id, r);
  }
  return map;
}

/**
 * The latest performance snapshot per reference, for rows the intake left at
 * zero. Since 2026-09-12 the bridge writes every new reference with views,
 * likes and saves of 0 and keeps the real numbers in the snapshots table
 * (Garreth, 2026-09-26: read the snapshot, do not change the bridge). The
 * one-off backfill fixed the rows that existed then; this covers the rest.
 */
async function snapshotsFor(ids: number[]): Promise<Map<number, { views: number; likes: number; saves: number }>> {
  const map = new Map<number, { views: number; likes: number; saves: number }>();
  if (!ids.length) return map;
  const rows = await dbGetAll<{ source_reference_id: number; views: number | null; likes: number | null; bookmarks: number | null }>(
    `source_performance_snapshots?select=source_reference_id,views,likes,bookmarks&source_reference_id=in.(${ids.join(",")})&views=gt.0&order=observed_at.desc`,
  ).catch(fallback("snapshots", []));
  for (const r of rows) {
    if (!map.has(r.source_reference_id)) map.set(r.source_reference_id, { views: Number(r.views) || 0, likes: Number(r.likes) || 0, saves: Number(r.bookmarks) || 0 });
  }
  return map;
}

interface PickRow {
  id: number;
  reference_id: number;
  tiktok_id: string;
  format: string;
  media_type: string;
  slide_count: number | null;
  outlier: number | string | null;
  pull_stars: number | null;
  niche: string | null;
  handler_note: string | null;
  handler_url: string | null;
  thumbnail_url: string | null;
  views: number | null;
  likes: number | null;
  saves: number | null;
  fit_score: number;
  fit_label: "fits" | "could" | "not_yet";
  fit_reasons: string[] | null;
  weekly_post_url: string | null;
  last_picked_at: string;
}

const PICK_COLS = "id,reference_id,tiktok_id,format,media_type,slide_count,outlier,pull_stars,niche,handler_note,handler_url,thumbnail_url,views,likes,saves,fit_score,fit_label,fit_reasons,weekly_post_url,last_picked_at";

async function picksFor(ids: number[]): Promise<Map<number, PickRow>> {
  const map = new Map<number, PickRow>();
  if (!ids.length) return map;
  const rows = await dbGetAll<PickRow>(`handler_picks?select=${PICK_COLS}&reference_id=in.(${ids.join(",")})`).catch(fallback("handler picks", []));
  for (const r of rows) map.set(r.reference_id, r);
  return map;
}

/** Handler keeps each slideshow's slides at /posts/slideshows/<post id>/<0-based slide>. */
export const handlerSlide = (tiktokId: string, index: number) => `https://aaas-handler.com/posts/slideshows/${tiktokId}/${index}`;

function pickInfo(p: PickRow): HandlerPickInfo {
  return {
    pickId: p.id,
    format: p.format,
    fitScore: p.fit_score,
    fit: p.fit_label,
    fitReasons: p.fit_reasons ?? [],
    outlier: numOrNull(p.outlier),
    pullStars: p.pull_stars,
    niche: p.niche,
    note: p.handler_note,
    handlerUrl: p.handler_url,
    weeklyPostUrl: p.weekly_post_url,
    pickedAt: p.last_picked_at,
  };
}

async function personal(viewer: string, ids: number[]): Promise<{ saved: Set<number>; votes: Map<number, "up" | "down"> }> {
  if (!ids.length) return { saved: new Set(), votes: new Map() };
  const list = ids.join(",");
  const [saves, votes] = await Promise.all([
    dbGetAll<{ reference_id: number }>(`reference_favourites?select=reference_id&saved_by=eq.${enc(viewer)}&reference_id=in.(${list})`),
    dbGetAll<{ reference_id: number; vote: "up" | "down" }>(`reference_votes?select=reference_id,vote&voted_by=eq.${enc(viewer)}&reference_id=in.(${list})`),
  ]);
  return { saved: new Set(saves.map((s) => s.reference_id)), votes: new Map(votes.map((v) => [v.reference_id, v.vote])) };
}

async function hydrate(rows: RefRow[], viewer: string): Promise<Reference[]> {
  const ids = rows.map((r) => r.id);
  const zero = rows.filter((r) => !r.views).map((r) => r.id);
  const [beats, analyses, me, snaps, pictures, picks] = await Promise.all([beatsFor(ids), analysesFor(ids), personal(viewer, ids), snapshotsFor(zero), picturesFor(ids), picksFor(ids)]);
  return rows.map((r) => {
    const a = analyses.get(r.id);
    const pick = picks.get(r.id);
    const own = r.views ? { views: r.views, likes: r.likes, saves: r.saves } : (snaps.get(r.id) ?? { views: r.views, likes: r.likes, saves: r.saves });
    // A Handler pick's numbers are refreshed on every daily run; the library row is not.
    const counts = pick && (pick.views ?? 0) > (own.views ?? 0) ? { views: pick.views, likes: pick.likes, saves: pick.saves } : own;
    const inventory = mediaOf(a);
    const ours = pictures.ours.get(r.id);
    const evidence = pictures.evidence.get(r.id) ?? [];
    const handlerSlides = pick?.media_type === "slideshow" ? (pick.slide_count ?? 0) : 0;
    const known = Math.max(inventory.length, evidence.length, ours ? Math.max(...ours.keys()) : 0, handlerSlides);
    // Slide by slide, the first place that still has the picture; Handler's copy last.
    const media = Array.from({ length: known }, (_, i) => ours?.get(i + 1) ?? inventory[i] ?? evidence[i] ?? (i < handlerSlides ? handlerSlide(pick!.tiktok_id, i) : null));
    // Our copy of the cover, else our copy of the first slide (some covers
    // were already gone from Virlo's storage when we came to copy them),
    // else the link the intake gave us.
    const cover = ours?.get(0) ?? ours?.get(1) ?? r.thumbnail_url ?? pick?.thumbnail_url ?? null;
    const b = beats.get(r.id) ?? [];
    const slides: Reference["slides"] = (b.length ? b : media.map((_, i) => ({ position: i + 1, visible_copy: null, visual_description: null, narrative_role: null }))).map((s, i) => ({
      position: s.position,
      media: media[s.position - 1] ?? media[i] ?? (i === 0 ? cover : null),
      copy: s.visible_copy,
      visual: s.visual_description,
      role: s.narrative_role,
    }));
    if (!slides.length) slides.push({ position: 1, media: cover, copy: null, visual: null, role: null });
    const topicText = a?.topic ?? "";
    const topics = [...new Set([...topicText.split(",").map((t) => t.trim()).filter(Boolean), ...((a?.inferred?.topic_tags as string[] | undefined) ?? [])])].slice(0, 4);
    return {
      id: r.id,
      platform: r.platform,
      handle: r.creator_handle,
      hook: r.hook_text,
      sourceUrl: r.source_url,
      thumbnail: cover,
      slides,
      views: counts.views,
      likes: counts.likes,
      saves: counts.saves,
      publishedAt: r.published_at,
      topics,
      hookFamily: a?.hook_family ?? r.hook_type,
      score: Number(r.total_score) || 0,
      createdAt: r.created_at,
      saved: me.saved.has(r.id),
      vote: me.votes.get(r.id) ?? null,
      trendingAt: r.trending_at,
      reach: r.trending_at ? numOrNull(r.views_normalized) : null,
      otherNiche: (r.niche_tags ?? []).includes("other_niches"),
      handler: pick ? pickInfo(pick) : null,
      video: pick?.media_type === "video" ? { embed: `https://www.tiktok.com/embed/v2/${pick.tiktok_id}` } : null,
    };
  });
}

/** The library's ranking (DEV-36): best score first, then views, then id. */
const ORDER = "order=total_score.desc.nullslast,views_normalized.desc.nullslast,id.asc";

export interface FeedCursor {
  score: number | null;
  views: number | null;
  id: number;
}

/**
 * Everything that sorts after the cursor row, in the feed's own order:
 * score, then views, then id, with a missing score or view count last.
 * The page boundary has to use every column the order uses. It used to use
 * score and id only, so carousels sharing a score were skipped or repeated
 * across pages, and one with no score could never be reached (PR #31 review
 * item 5).
 */
export function afterFilter(c: FeedCursor): string {
  const tie =
    c.views === null
      ? `and(views_normalized.is.null,id.gt.${c.id})`
      : `or(views_normalized.lt.${c.views},views_normalized.is.null,and(views_normalized.eq.${c.views},id.gt.${c.id}))`;
  return c.score === null
    ? `&and=(total_score.is.null,${tie})`
    : `&or=(total_score.lt.${c.score},total_score.is.null,and(total_score.eq.${c.score},${tie}))`;
}

/** Which part of the feed: the main library, or carousels the outlier radar found outside the peptide niche (tagged `other_niches`). */
export type FeedNiche = "main" | "other";

/** The cursor and the niche as one PostgREST `and=` filter, so the two never clash as repeated `or=` keys. */
export function feedFilter(c: FeedCursor | null, niche: FeedNiche): string {
  const parts: string[] = [niche === "other" ? "niche_tags.cs.{other_niches}" : "or(niche_tags.is.null,niche_tags.not.cs.{other_niches})"];
  if (c) {
    const tie =
      c.views === null
        ? `and(views_normalized.is.null,id.gt.${c.id})`
        : `or(views_normalized.lt.${c.views},views_normalized.is.null,and(views_normalized.eq.${c.views},id.gt.${c.id}))`;
    parts.push(c.score === null ? `and(total_score.is.null,${tie})` : `or(total_score.lt.${c.score},total_score.is.null,and(total_score.eq.${c.score},${tie}))`);
  }
  return `&and=(${parts.join(",")})`;
}

const numOrNull = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

/**
 * Handler picks in the main feed (Garreth, 2026-12-02): they rank first, but
 * the trending formats from other sources must not be buried under them. So a
 * Handler pick takes the first place and then every third place (1, 4, 7, …),
 * and the other two places in three keep the library's own order. Only picks
 * from the last two weeks go in; older ones stay in the Handler picks section
 * and in search. If one side runs out, the other fills the page.
 */
export const PICK_EVERY = 3;
export const PICK_FRESH_DAYS = 14;

export function interleave<T>(picks: T[], regular: T[], every = PICK_EVERY): T[] {
  const out: T[] = [];
  let p = 0;
  let r = 0;
  while (p < picks.length || r < regular.length) {
    const pickTurn = out.length % every === 0;
    if ((pickTurn && p < picks.length) || r >= regular.length) out.push(picks[p++]);
    else out.push(regular[r++]);
  }
  return out;
}

/** The fresh Handler picks this person has not seen, best fit first, after the last one already shown. */
async function freshPicks(seenIds: Set<number>, afterPick: number | null, n: number): Promise<{ refIds: number[]; pickIds: number[]; more: boolean; fresh: number[] }> {
  const since = new Date(Date.now() - PICK_FRESH_DAYS * 864e5).toISOString();
  const rows = await dbGetAll<{ id: number; reference_id: number; fit_score: number }>(
    `handler_picks?select=id,reference_id,fit_score&last_picked_at=gte.${since}&order=fit_score.desc,id.asc`,
  ).catch(fallback("fresh handler picks", []));
  let start = 0;
  if (afterPick !== null) {
    const at = rows.findIndex((r) => r.id === afterPick);
    start = at >= 0 ? at + 1 : 0;
  }
  const unseen = rows.slice(start).filter((r) => !seenIds.has(r.reference_id));
  const taken = unseen.slice(0, n);
  return { refIds: taken.map((r) => r.reference_id), pickIds: taken.map((r) => r.id), more: unseen.length > n, fresh: rows.map((r) => r.reference_id) };
}

/**
 * The carousels this person has not seen, keyset-paged (DEV-45). `afterId` is
 * the last library carousel already shown and `afterPick` the last Handler
 * pick (its pick id); the main feed mixes the two (see `interleave`).
 */
export async function unseenFeed(viewer: string, afterId: number | null, niche: FeedNiche = "main", afterPick: number | null = null): Promise<{ items: Reference[]; more: boolean; cursor: { afterId: number | null; afterPick: number | null } }> {
  const seen = await dbGetAll<{ reference_id: number }>(`reference_seen?select=reference_id&seen_by=eq.${enc(viewer)}`);
  const seenIds = new Set(seen.map((s) => s.reference_id));
  const slots = niche === "main" ? Math.ceil(PAGE / PICK_EVERY) : 0;
  const picked = slots ? await freshPicks(seenIds, afterPick, slots) : { refIds: [], pickIds: [], more: false, fresh: [] };
  // A fresh pick comes through its own slot, never twice.
  const skip = new Set([...seenIds, ...picked.fresh]);
  const want = PAGE - picked.refIds.length;
  const out: RefRow[] = [];
  let cursor: FeedCursor | null = null;
  if (afterId !== null) {
    const [at] = await dbGet<RefRow[]>(`references_unified?select=id,total_score,views_normalized&id=eq.${afterId}`);
    if (at) cursor = { score: numOrNull(at.total_score), views: numOrNull(at.views_normalized), id: at.id };
  }
  let more = true;
  while (out.length < want && more) {
    const page: RefRow[] = await dbGet<RefRow[]>(`references_unified?select=${REF_COLS}&format=eq.carousel${feedFilter(cursor, niche)}&${ORDER}&limit=${PAGE * 2}`);
    more = page.length === PAGE * 2;
    let lastTaken: RefRow | null = null;
    for (const r of page) {
      if (out.length >= want) break;
      lastTaken = r;
      if (!skip.has(r.id)) out.push(r);
    }
    // Carry on from the last row looked at, not the last row fetched: the
    // rows after it on this page have not been shown to anyone yet.
    if (!lastTaken) break;
    if (lastTaken !== page[page.length - 1]) more = true;
    cursor = { score: numOrNull(lastTaken.total_score), views: numOrNull(lastTaken.views_normalized), id: lastTaken.id };
  }
  const pickRows = picked.refIds.length ? await dbGetAll<RefRow>(`references_unified?select=${REF_COLS}&id=in.(${picked.refIds.join(",")})`) : [];
  const byId = new Map(pickRows.map((r) => [r.id, r]));
  const ordered = picked.refIds.map((id) => byId.get(id)).filter((r): r is RefRow => Boolean(r));
  // The next page carries on from the last library carousel and the last pick, each in its own order.
  const nextCursor = { afterId: cursor?.id ?? afterId, afterPick: picked.pickIds[picked.pickIds.length - 1] ?? afterPick };
  return { items: await hydrate(interleave(ordered, out), viewer), more: more || picked.more, cursor: nextCursor };
}

/** What this person has already seen, most recently seen first. */
export async function seenFeed(viewer: string, before: string | null): Promise<{ items: Reference[]; more: boolean }> {
  const filter = before ? `&seen_at=lt.${enc(before)}` : "";
  const seen = await dbGet<{ reference_id: number; seen_at: string }[]>(`reference_seen?select=reference_id,seen_at&seen_by=eq.${enc(viewer)}${filter}&order=seen_at.desc&limit=${PAGE}`);
  if (!seen.length) return { items: [], more: false };
  // No format filter: seen rows only come from the feed, which since 2026-12-02 also shows Handler's videos.
  const rows = await dbGetAll<RefRow>(`references_unified?select=${REF_COLS}&id=in.(${seen.map((s) => s.reference_id).join(",")})`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = seen.map((s) => byId.get(s.reference_id)).filter((r): r is RefRow => Boolean(r));
  const items = await hydrate(ordered, viewer);
  return { items: items.map((i) => ({ ...i, seenAt: seen.find((s) => s.reference_id === i.id)?.seen_at })), more: seen.length === PAGE };
}

export async function markSeen(viewer: string, ids: number[]): Promise<void> {
  if (!ids.length) return;
  await dbInsert("reference_seen", ids.map((reference_id) => ({ reference_id, seen_by: viewer })), { upsert: "reference_id,seen_by" });
}

/** Seen rows only ever name what the feed showed (carousels and Handler's videos), so the difference of the counts is the unseen count. */
export async function unseenCount(viewer: string): Promise<number> {
  const [all, videos, seen] = await Promise.all([
    dbCount("references_unified?format=eq.carousel"),
    // Handler's videos are the only videos the feed shows (2026-12-02).
    dbCount("handler_picks?media_type=eq.video").catch(fallback("handler video count", 0)),
    dbCount(`reference_seen?seen_by=eq.${enc(viewer)}`),
  ]);
  return Math.max(0, all + videos - seen);
}

export async function savedFeed(viewer: string, limit = 200): Promise<Reference[]> {
  const saves = await dbGet<{ reference_id: number; saved_at: string }[]>(`reference_favourites?select=reference_id,saved_at&saved_by=eq.${enc(viewer)}&order=saved_at.desc&limit=${limit}`);
  if (!saves.length) return [];
  const rows = await dbGetAll<RefRow>(`references_unified?select=${REF_COLS}&id=in.(${saves.map((s) => s.reference_id).join(",")})`);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return hydrate(saves.map((s) => byId.get(s.reference_id)).filter((r): r is RefRow => Boolean(r)), viewer);
}

export async function toggleSave(viewer: string, id: number): Promise<boolean> {
  const existing = await dbGet<{ id: number }[]>(`reference_favourites?select=id&saved_by=eq.${enc(viewer)}&reference_id=eq.${id}`);
  if (existing.length) {
    await dbDelete(`reference_favourites?saved_by=eq.${enc(viewer)}&reference_id=eq.${id}`);
    return false;
  }
  await dbInsert("reference_favourites", { reference_id: id, saved_by: viewer }, { upsert: "reference_id,saved_by" });
  return true;
}

export async function castVote(viewer: string, id: number, vote: "up" | "down" | null, query: string | null): Promise<"up" | "down" | null> {
  if (vote === null) {
    await dbDelete(`reference_votes?voted_by=eq.${enc(viewer)}&reference_id=eq.${id}`);
    return null;
  }
  await dbInsert("reference_votes", { reference_id: id, voted_by: viewer, vote, query, voted_at: new Date().toISOString() }, { upsert: "reference_id,voted_by" });
  return vote;
}

export async function getReference(viewer: string, id: number): Promise<Reference | null> {
  const rows = await dbGet<RefRow[]>(`references_unified?select=${REF_COLS}&id=eq.${id}`);
  if (!rows[0]) return null;
  return (await hydrate(rows, viewer))[0] ?? null;
}

/** Trending: outlier finds from the last week, newest first; failing that, the top of the newest scrape. */
export async function trending(viewer: string, n = 4): Promise<{ asOf: string | null; isToday: boolean; items: Reference[] }> {
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const hot = await dbGet<RefRow[]>(`references_unified?select=${REF_COLS}&format=eq.carousel&trending_at=gte.${week}&order=trending_at.desc&limit=${n}`);
  if (hot.length) {
    const asOf = hot[0].trending_at;
    return { asOf, isToday: (asOf ?? "").slice(0, 10) === new Date().toISOString().slice(0, 10), items: await hydrate(hot, viewer) };
  }
  const newest = await dbGet<{ created_at: string }[]>(`references_unified?select=created_at&format=eq.carousel&order=created_at.desc&limit=1`);
  const at = newest[0]?.created_at ?? null;
  if (!at) return { asOf: null, isToday: false, items: [] };
  const day = at.slice(0, 10);
  const isToday = day === new Date().toISOString().slice(0, 10);
  const rows = await dbGet<RefRow[]>(`references_unified?select=${REF_COLS}&format=eq.carousel&created_at=gte.${day}T00:00:00Z&created_at=lt.${day}T23:59:59.999Z&${ORDER}&limit=${n}`);
  return { asOf: at, isToday, items: await hydrate(rows, viewer) };
}

const PLAIN: Record<string, string> = {
  outcome_preview: "Outcome preview",
  list_with_introduction: "List with an introduction",
  information_gap: "Information gap",
  contradiction: "Contradiction",
  recognition: "Recognition",
  question: "Question",
  list: "List",
};

function plainWord(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v);
  return PLAIN[s] ?? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export async function getAnalysis(id: number): Promise<ReferenceAnalysis> {
  const a = (await analysesFor([id])).get(id);
  if (!a) return { status: "none", readAt: null, summary: {}, howItWorks: {}, keep: [], limits: [], themes: [], questions: [], slidesRead: null };
  const inf = a.inferred ?? {};
  const payoff = inf.payoff as { position?: number | null; description?: string } | undefined;
  const pattern = inf.reusable_pattern as { invariants?: string[]; limitations?: string[] } | undefined;
  const response = inf.audience_response as { themes?: { theme: string }[]; questions?: (string | { question?: string })[] } | undefined;
  const coverage = (a.observed?.coverage as { inspected_images?: number; supplied_images?: number } | undefined) ?? {};
  const first = inf.first_product_slide as number | null | undefined;
  const summary: Record<string, string> = {};
  const put = (k: string, v: unknown) => { const w = plainWord(v); if (w) summary[k] = w; };
  put("Topic", a.topic);
  put("Angle", a.angle);
  put("Hook family", a.hook_family);
  put("Story structure", inf.story_structure);
  put("Emotional tone", a.emotional_tone);
  put("Visual style", a.visual_style);
  if (first) summary["First shown"] = `Slide ${first}`;
  const how: Record<string, string> = {};
  // The short "why it's working" read leads (outlier radar, 2026-10-31).
  if (typeof inf.why_it_works === "string" && inf.why_it_works) how["Why it's working"] = inf.why_it_works;
  if (typeof inf.hook_mechanism === "string") how["Why it hooks"] = inf.hook_mechanism;
  if (a.opener_treatment) how["Opener"] = a.opener_treatment;
  if (payoff?.description) how["Payoff"] = `${payoff.position ? `Slide ${payoff.position}. ` : ""}${payoff.description}`;
  if (a.proof_placement) how["Proof"] = a.proof_placement;
  if (a.cta_structure) how["Call to action"] = `${plainWord(a.cta_structure)}${inf.first_explicit_cta_slide ? ` (slide ${inf.first_explicit_cta_slide})` : ""}`;
  const remake = (inf.replication as { peptide_adaptation?: string | null } | null | undefined)?.peptide_adaptation;
  if (remake) how["Remake for peptides"] = remake;
  const st = a.inspection_status === "complete" ? "complete" : a.inspection_status === "blocked" ? "blocked" : "partial";
  return {
    status: st,
    readAt: a.updated_at,
    summary,
    howItWorks: how,
    keep: pattern?.invariants ?? [],
    limits: pattern?.limitations ?? [],
    themes: (response?.themes ?? []).map((t) => t.theme).filter(Boolean),
    // The reader writes each question as { question, evidence_comment_ids }; a bare object here crashes the Analysis tab.
    questions: (response?.questions ?? []).map((q) => (typeof q === "string" ? q : q?.question ?? "")).filter(Boolean),
    slidesRead: coverage.supplied_images ? { read: coverage.inspected_images ?? 0, of: coverage.supplied_images } : null,
  };
}

interface DigestRow {
  id: number;
  received_at: string;
  subject: string | null;
  body: string | null;
  analysis: { rules?: { rule: string; confidence?: string; types?: string[] }[]; reference_ids?: number[]; queued?: { url: string; queued_at: string }[] } | null;
  analysed_at: string | null;
  carousel_count: number | null;
}

export async function listDigests(viewer: string): Promise<Digest[]> {
  const rows = await dbGet<DigestRow[]>("study_digests?select=id,received_at,subject,body,analysis,analysed_at,carousel_count&order=received_at.desc&limit=60");
  const ids = [...new Set(rows.flatMap((r) => r.analysis?.reference_ids ?? []))];
  const refs = ids.length ? await hydrate(await dbGetAll<RefRow>(`references_unified?select=${REF_COLS}&format=eq.carousel&id=in.(${ids.join(",")})`), viewer) : [];
  const byId = new Map(refs.map((r) => [r.id, r]));
  return rows.map((r) => ({
    id: r.id,
    receivedAt: r.received_at,
    subject: r.subject,
    body: r.body,
    analysedAt: r.analysed_at,
    carouselCount: r.carousel_count,
    rules: (r.analysis?.rules ?? []).map((x) => ({ rule: x.rule, confidence: x.confidence ?? null, types: x.types ?? [] })),
    carousels: (r.analysis?.reference_ids ?? []).map((id) => byId.get(id)).filter((x): x is Reference => Boolean(x)),
    queued: (r.analysis?.queued ?? []).map((q) => ({ url: q.url, queuedAt: q.queued_at })),
  }));
}

interface RuleRow {
  id: number;
  rule_key: string;
  category: string | null;
  rule_text: string;
  rationale: string | null;
  confidence: string | null;
  status: string;
  source: string;
  support_count: number;
  platform: string | null;
  updated_at: string;
}

export async function listKnowledge(): Promise<KnowledgeRule[]> {
  const rows = await dbGetAll<RuleRow>("content_knowledge_base?select=id,rule_key,category,rule_text,rationale,confidence,status,source,support_count,platform,updated_at&order=updated_at.desc");
  return rows.map((r) => ({
    id: r.id,
    ruleKey: r.rule_key,
    category: r.category,
    ruleText: r.rule_text,
    rationale: r.rationale,
    confidence: r.confidence,
    status: r.status,
    source: r.source,
    supportCount: r.support_count,
    platform: r.platform,
    updatedAt: r.updated_at,
  }));
}

export async function setRuleStatus(id: number, status: "active" | "rejected", by: string): Promise<void> {
  await dbPatch(`content_knowledge_base?id=eq.${id}`, { status, approved_by: by, updated_at: new Date().toISOString() });
}

/**
 * The Handler picks section (2026-12-02): every pick, best fit first, then
 * the most recently picked. Nothing is hidden for not fitting.
 */
export async function handlerPicks(viewer: string, offset: number): Promise<{ items: Reference[]; more: boolean }> {
  const rows = await dbGet<{ reference_id: number }[]>(`handler_picks?select=reference_id&order=fit_score.desc,last_picked_at.desc,id.asc&offset=${offset}&limit=${PAGE + 1}`);
  const ids = rows.slice(0, PAGE).map((r) => r.reference_id);
  if (!ids.length) return { items: [], more: false };
  const refs = await dbGetAll<RefRow>(`references_unified?select=${REF_COLS}&id=in.(${ids.join(",")})`);
  const byId = new Map(refs.map((r) => [r.id, r]));
  return { items: await hydrate(ids.map((id) => byId.get(id)).filter((r): r is RefRow => Boolean(r)), viewer), more: rows.length > PAGE };
}
