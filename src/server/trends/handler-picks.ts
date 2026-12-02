/**
 * Handler picks (Garreth, 2026-12-02). The Story Wall format that gave us a
 * 258k-view post came from Handler (gethandler.ai), whose founder posts the
 * week's best TikTok slideshows on X. A daily n8n robot ("Trends: Handler
 * picks") asks Handler for its top winners in simple formats and looks up
 * the accounts named in the weekly X post; it leaves what it finds in
 * `handler_pick_inbox`, and the daily run (`processInbox`) saves it with
 * `ingestPicks`.
 *
 * Each pick becomes (or links to) a reference in `references_unified`,
 * tagged `handler_pick`, and a row in `handler_picks` with its "fits us"
 * score (src/server/trends/handler-fit.ts).
 */
import { dbGet, dbGetAll, dbInsert, dbPatch, enc } from "@/server/carousel/repo/db";
import { fitOf, outlierNumber } from "@/server/trends/handler-fit";

/** A post as Handler's find_winners and search_library return it. */
export interface HandlerPost {
  id?: string | null;
  url?: string | null;
  sourceUrl?: string | null;
  handle?: string | null;
  outlierLabel?: string | number | null;
  pullStars?: number | null;
  views?: number | null;
  likes?: number | null;
  comments?: number | null;
  saves?: number | null;
  durationSec?: number | null;
  format?: string | null;
  industryLabel?: string | null;
  niche?: string | null;
  mediaType?: string | null;
  slideCount?: number | null;
  hook?: string | null;
  thumbnailUrl?: string | null;
}

export interface IngestResult {
  received: number;
  skipped: { url: string | null; why: string }[];
  added: number;
  linked: number;
  refreshed: number;
}

export const HANDLER_TAG = "handler_pick";

/** The TikTok post id in a /video/ or /photo/ link. */
export function tiktokIdOf(url: string | null | undefined): string | null {
  const m = /tiktok\.com\/@[^/]+\/(?:video|photo)\/(\d{8,25})/.exec(url ?? "");
  return m ? m[1] : null;
}

/** A TikTok id carries its post time: the top 32 bits are seconds since 1970. */
export function postedAtFromId(id: string): string | null {
  try {
    const secs = Number(BigInt(id) >> BigInt(32));
    if (secs < 1_400_000_000 || secs > Date.now() / 1000 + 86400) return null;
    return new Date(secs * 1000).toISOString();
  } catch {
    return null;
  }
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
const industryOf = (label: string | null | undefined) => (label ? label.toLowerCase().replace(/\s+/g, "_") : null);

interface PickRow {
  id: number;
  tiktok_id: string;
  reference_id: number;
  found_via: "winners" | "weekly_post";
}

interface RefLite {
  id: number;
  source_url: string | null;
  niche_tags: string[] | null;
}

/** Saves a run's picks. Safe to send the same post again: it refreshes the numbers and its "last picked" time. */
export async function ingestPicks(posts: HandlerPost[], opts: { foundVia: "winners" | "weekly_post"; weeklyPostUrl?: string | null }): Promise<IngestResult> {
  const out: IngestResult = { received: posts.length, skipped: [], added: 0, linked: 0, refreshed: 0 };
  const byId = new Map<string, HandlerPost>();
  for (const p of posts) {
    const id = tiktokIdOf(p.sourceUrl);
    if (!id) { out.skipped.push({ url: p.sourceUrl ?? null, why: "not a TikTok post link" }); continue; }
    if ((p.format ?? "").toLowerCase() === "app_demo") { out.skipped.push({ url: p.sourceUrl ?? null, why: "app demo" }); continue; }
    byId.set(id, p);
  }
  const ids = [...byId.keys()];
  if (!ids.length) return out;

  const known = new Map((await dbGetAll<PickRow>(`handler_picks?select=id,tiktok_id,reference_id,found_via&tiktok_id=in.(${ids.join(",")})`)).map((r) => [r.tiktok_id, r]));

  // Posts the library already had (from Virlo, the radar, a manual add) are linked, not copied.
  const fresh = ids.filter((id) => !known.has(id));
  const existing = new Map<string, RefLite>();
  for (let i = 0; i < fresh.length; i += 20) {
    const part = fresh.slice(i, i + 20);
    const rows = await dbGet<RefLite[]>(`references_unified?select=id,source_url,niche_tags&or=(${part.map((id) => `source_url.like.*${id}*`).join(",")})&order=id.asc`);
    for (const r of rows) {
      const id = part.find((x) => (r.source_url ?? "").includes(x));
      if (id && !existing.has(id)) existing.set(id, r);
    }
  }

  const now = new Date().toISOString();
  const pickRows: Record<string, unknown>[] = [];
  for (const id of ids) {
    const p = byId.get(id)!;
    const fmt = (p.format ?? "other").toLowerCase();
    const media = (p.mediaType ?? (fmt === "slideshow" ? "slideshow" : "video")).toLowerCase() === "slideshow" ? "slideshow" : "video";
    const outlier = outlierNumber(p.outlierLabel ?? null);
    const fit = fitOf({ format: fmt, mediaType: media, niche: p.niche ?? null, note: p.hook ?? null, industry: industryOf(p.industryLabel), durationSec: num(p.durationSec), outlier, pullStars: num(p.pullStars) });
    const source = p.sourceUrl!.split("?")[0];

    let referenceId: number;
    const had = known.get(id);
    if (had) {
      referenceId = had.reference_id;
      out.refreshed++;
    } else if (existing.has(id)) {
      const r = existing.get(id)!;
      referenceId = r.id;
      const tags = r.niche_tags ?? [];
      if (!tags.includes(HANDLER_TAG)) await dbPatch(`references_unified?id=eq.${r.id}`, { niche_tags: [...tags, HANDLER_TAG] });
      out.linked++;
    } else {
      const [row] = await dbInsert<{ id: number }>(
        "references_unified",
        {
          ref_id: `REF-HANDLER-${id}`,
          format: media === "video" ? "short_video" : "carousel",
          platform: "tiktok",
          source_url: source,
          thumbnail_url: p.thumbnailUrl ?? null,
          creator_handle: p.handle ?? null,
          views: num(p.views),
          likes: num(p.likes),
          saves: num(p.saves),
          total_score: 0,
          status: "ingested",
          scoring_version: "handler-pick-v1",
          niche_tags: [HANDLER_TAG, `handler_format:${fmt}`],
          published_at: postedAtFromId(id),
        },
        { upsert: "ref_id" },
      );
      referenceId = row.id;
      out.added++;
    }

    pickRows.push({
      reference_id: referenceId,
      tiktok_id: id,
      handler_post_id: p.id ?? null,
      handler_url: p.url ?? null,
      source_url: source,
      handle: p.handle ?? null,
      format: fmt,
      media_type: media,
      slide_count: num(p.slideCount),
      duration_sec: num(p.durationSec),
      outlier,
      pull_stars: num(p.pullStars),
      industry: industryOf(p.industryLabel),
      niche: p.niche ?? null,
      handler_note: p.hook ?? null,
      thumbnail_url: p.thumbnailUrl ?? null,
      views: num(p.views),
      likes: num(p.likes),
      saves: num(p.saves),
      comments: num(p.comments),
      // A post the weekly X post named keeps that mark when the daily search finds it again.
      found_via: had?.found_via === "weekly_post" ? "weekly_post" : opts.foundVia,
      weekly_post_url: opts.foundVia === "weekly_post" ? (opts.weeklyPostUrl ?? null) : undefined,
      fit_score: fit.score,
      fit_label: fit.label,
      fit_reasons: fit.reasons,
      last_picked_at: now,
    });
  }
  // `first_picked_at` is left to its default, so a refresh never moves it.
  const clean = pickRows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
  const withUrl = clean.filter((r) => "weekly_post_url" in r);
  const without = clean.filter((r) => !("weekly_post_url" in r));
  if (withUrl.length) await dbInsert("handler_picks", withUrl, { upsert: "tiktok_id" });
  if (without.length) await dbInsert("handler_picks", without, { upsert: "tiktok_id" });
  return out;
}

/* ---------------------------------------------------------------------------
 * The weekly X post. Handler's founder (@consumerxai) and Handler's account
 * (@handlerai_) post "the best viral slideshow hooks i saved this week" on
 * Fridays, naming each TikTok account with its views. The post holds no
 * TikTok links (they are in the replies), so the robot looks each account up
 * in Handler's library.
 * ------------------------------------------------------------------------- */

export const WEEKLY_ACCOUNTS = ["handlerai_", "consumerxai"];

export interface WeeklyPost {
  url: string;
  postedAt: string;
  handles: { handle: string; views: string | null }[];
}

/** "lexsanchezgallo -> 3.4m views -> outlier score 1607x" → lexsanchezgallo. Lines that are links are left out. */
export function handlesInPost(text: string): { handle: string; views: string | null }[] {
  const seen = new Set<string>();
  const out: { handle: string; views: string | null }[] = [];
  for (const raw of text.replace(/&gt;/g, ">").split(/\n/)) {
    const m = /^\s*@?([A-Za-z0-9._]{2,30})\s*(?:->|→|—|-)\s*([\d.,]+\s*[kmb]?)\s*views/i.exec(raw);
    if (!m || /^https?$/i.test(m[1]) || m[1].includes("t.co")) continue;
    const h = m[1].replace(/\.+$/, "").toLowerCase();
    if (seen.has(h)) continue;
    seen.add(h);
    out.push({ handle: h, views: m[2].replace(/\s+/g, "") });
  }
  return out;
}

interface XPost {
  url?: string;
  rest_id?: string;
  core?: { user_results?: { result?: { core?: { screen_name?: string } } } };
  legacy?: { full_text?: string; created_at?: string };
  note_tweet?: { note_tweet_results?: { result?: { text?: string } } };
}

/** Picks the newest weekly post from a search's results, within the last ten days. */
export function newestWeeklyPost(posts: XPost[], now = Date.now()): WeeklyPost | null {
  let best: WeeklyPost | null = null;
  for (const p of posts) {
    const who = (p.core?.user_results?.result?.core?.screen_name ?? "").toLowerCase();
    if (!WEEKLY_ACCOUNTS.includes(who)) continue;
    const at = p.legacy?.created_at ? new Date(p.legacy.created_at) : null;
    if (!at || Number.isNaN(at.getTime()) || now - at.getTime() > 10 * 864e5) continue;
    const text = p.note_tweet?.note_tweet_results?.result?.text ?? p.legacy?.full_text ?? "";
    const handles = handlesInPost(text);
    if (!handles.length) continue;
    if (!best || at.toISOString() > best.postedAt) best = { url: p.url ?? `https://x.com/${who}/status/${p.rest_id}`, postedAt: at.toISOString(), handles };
  }
  return best;
}

/** Finds this week's post through ScrapeCreators' X search (1 credit). */
export async function findWeeklyPost(): Promise<WeeklyPost | null> {
  const key = process.env.SCRAPECREATORS_API_KEY;
  if (!key) throw new Error("SCRAPECREATORS_API_KEY is not set");
  const q = enc("handlerai_ best viral slideshow hooks i saved this week");
  const res = await fetch(`https://api.scrapecreators.com/v1/twitter/search/posts?query=${q}`, { headers: { "x-api-key": key }, signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!res.ok) throw new Error(`ScrapeCreators X search answered ${res.status}`);
  const j = (await res.json()) as { posts?: XPost[] };
  return newestWeeklyPost(j.posts ?? []);
}

/* ---------------------------------------------------------------------------
 * The inbox (supabase/migrations/20261202072825_handler_pick_inbox.sql). The
 * n8n robot holds no key for the dashboard, so it and the dashboard meet in a
 * table: the dashboard drops the weekly post's accounts in as `handle` rows;
 * n8n drops Handler's posts in as `post` rows; the dashboard saves those.
 * ------------------------------------------------------------------------- */

/** Fridays: reads this week's X post and queues its accounts for n8n to look up in Handler. */
export async function queueWeeklyHandles(): Promise<{ post: WeeklyPost | null; queued: number }> {
  const post = await findWeeklyPost();
  if (!post) return { post: null, queued: 0 };
  // A second run the same week queues nothing new; the partial unique index on (handle, weekly_post_url) is the backstop.
  const already = await dbGet<{ handle: string }[]>(`handler_pick_inbox?select=handle&kind=eq.handle&weekly_post_url=eq.${enc(post.url)}`);
  const have = new Set(already.map((r) => r.handle));
  const rows = post.handles.filter((h) => !have.has(h.handle)).map((h) => ({ kind: "handle", handle: h.handle, found_via: "weekly_post", weekly_post_url: post.url }));
  if (rows.length) await dbInsert("handler_pick_inbox", rows);
  return { post, queued: rows.length };
}

interface InboxPost {
  id: number;
  post: HandlerPost;
  found_via: "winners" | "weekly_post";
  weekly_post_url: string | null;
}

/** Daily: saves the posts n8n dropped in the inbox as picks, and marks each row done or failed. */
export async function processInbox(): Promise<IngestResult & { rows: number; failed: number }> {
  const rows = await dbGet<InboxPost[]>("handler_pick_inbox?select=id,post,found_via,weekly_post_url&kind=eq.post&status=eq.pending&order=id.asc&limit=300");
  const total: IngestResult & { rows: number; failed: number } = { received: 0, skipped: [], added: 0, linked: 0, refreshed: 0, rows: rows.length, failed: 0 };
  const groups = new Map<string, InboxPost[]>();
  for (const r of rows) {
    const k = `${r.found_via}|${r.weekly_post_url ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const group of groups.values()) {
    const ids = group.map((g) => g.id).join(",");
    try {
      const res = await ingestPicks(group.map((g) => g.post), { foundVia: group[0].found_via, weeklyPostUrl: group[0].weekly_post_url });
      total.received += res.received;
      total.added += res.added;
      total.linked += res.linked;
      total.refreshed += res.refreshed;
      total.skipped.push(...res.skipped);
      await dbPatch(`handler_pick_inbox?id=in.(${ids})`, { status: "done", processed_at: new Date().toISOString() });
    } catch (err) {
      total.failed += group.length;
      await dbPatch(`handler_pick_inbox?id=in.(${ids})`, { status: "failed", processed_at: new Date().toISOString(), note: err instanceof Error ? err.message.slice(0, 500) : "failed" });
    }
  }
  return total;
}

/** Re-scores every saved pick with the current "fits us" rules, for after the rules change. */
export async function rescorePicks(): Promise<{ picks: number; changed: number }> {
  const rows = await dbGetAll<{ id: number; format: string; media_type: string; niche: string | null; handler_note: string | null; industry: string | null; duration_sec: number | null; outlier: number | string | null; pull_stars: number | null; fit_score: number; fit_label: string }>(
    "handler_picks?select=id,format,media_type,niche,handler_note,industry,duration_sec,outlier,pull_stars,fit_score,fit_label",
  );
  let changed = 0;
  for (const r of rows) {
    const f = fitOf({ format: r.format, mediaType: r.media_type, niche: r.niche, note: r.handler_note, industry: r.industry, durationSec: r.duration_sec, outlier: r.outlier === null ? null : Number(r.outlier), pullStars: r.pull_stars });
    if (f.score === r.fit_score && f.label === r.fit_label) continue;
    await dbPatch(`handler_picks?id=eq.${r.id}`, { fit_score: f.score, fit_label: f.label, fit_reasons: f.reasons });
    changed++;
  }
  return { picks: rows.length, changed };
}
