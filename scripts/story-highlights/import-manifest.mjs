#!/usr/bin/env node
// Load a Story/Highlight batch (Character 6) into story_highlight_posts from
// its manifest.json, so the daily planner can give it out.
//
//   node --env-file=.env.local scripts/story-highlights/import-manifest.mjs --batch 2026-12-03
//   node --env-file=.env.local scripts/story-highlights/import-manifest.mjs --batch 2026-12-03 --dry
//
// The manifest is read from the public bucket:
//   rich-life-images/character-6/stories/<batch>/manifest.json
//
// Only rows that are new are written; an item already in the table is left
// exactly as it is, placement and all. An item is marked ready for the planner
// only when the manifest says it is approved AND watermark-cleaned (the order
// of work in the handover doc: review, upload, Garreth strips watermarks,
// then ready).

import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    batch: { type: "string" },
    dry: { type: "boolean", default: false },
  },
});

function stop(msg) {
  console.error(msg);
  process.exit(1);
}

if (!args.batch || !/^\d{4}-\d{2}-\d{2}$/.test(args.batch)) stop("--batch YYYY-MM-DD is needed.");
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !key) stop("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (run with --env-file=.env.local).");

const prefix = `character-6/stories/${args.batch}`;
const manifestUrl = `${base}/storage/v1/object/public/rich-life-images/${prefix}/manifest.json?v=${Date.now()}`;
const res = await fetch(manifestUrl);
if (!res.ok) stop(`Couldn't read ${manifestUrl} (HTTP ${res.status}).`);
const manifest = await res.json();
const items = manifest.items ?? [];
if (!Array.isArray(items) || items.length === 0) stop("The manifest has no items.");

const compact = args.batch.replaceAll("-", "");
const rows = items.map((it) => {
  if (!it.code || !["image", "video"].includes(it.type) || !it.category || !it.path || !it.url) {
    stop(`Item ${JSON.stringify(it.code)} is missing code, type, category, path or url.`);
  }
  const approved = it.review_status === "approved";
  const cleaned = it.watermark_cleaned === true;
  return {
    content_id: `SH-${compact}-${it.code}`,
    batch: args.batch,
    code: it.code,
    media_type: it.type,
    category: it.category,
    her_in_photo: it.her_in_photo === true,
    stage: it.stage ?? null,
    scene: it.scene ?? null,
    storage_path: it.path,
    media_url: it.url,
    width: it.width ?? null,
    height: it.height ?? null,
    duration_s: it.duration_s ?? null,
    review_status: ["approved", "rejected"].includes(it.review_status) ? it.review_status : "pending",
    watermark_cleaned: cleaned,
    scheduler_ready: approved && cleaned,
  };
});

const ready = rows.filter((r) => r.scheduler_ready).length;
console.log(`${rows.length} items in ${args.batch}: ${ready} ready, ${rows.length - ready} not ready.`);
if (args.dry) {
  console.log(rows.map((r) => `${r.content_id}  ${r.media_type}  ${r.category}${r.scheduler_ready ? "" : "  (not ready)"}`).join("\n"));
  process.exit(0);
}

const write = await fetch(`${base}/rest/v1/story_highlight_posts?on_conflict=content_id`, {
  method: "POST",
  headers: {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: "resolution=ignore-duplicates,return=representation",
  },
  body: JSON.stringify(rows),
});
if (!write.ok) stop(`Write refused (HTTP ${write.status}): ${await write.text()}`);
const added = await write.json();
console.log(`Added ${added.length} new; ${rows.length - added.length} were already there and were left alone.`);
