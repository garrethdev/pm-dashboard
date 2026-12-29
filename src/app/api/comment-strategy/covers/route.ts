import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { sbRest } from "@/lib/data/supabase";
import { resolveThumbnail } from "@/lib/data/top-posts";

const MAX = 60;
const PARALLEL = 6;

/**
 * GET /api/comment-strategy/covers?ids=1,2 — the cover picture of each video
 * on the Comment Strategy list, by first-hour check id. The same saved covers
 * as Top posts; one not saved yet, or 3 days old, costs one ScrapeCreators
 * credit, so the page only asks for the cards it shows.
 */
export async function GET(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").filter((s) => /^\d{1,15}$/.test(s)))].slice(0, MAX);
  if (!ids.length) return NextResponse.json({ covers: {} });
  try {
    const rows = await sbRest<{ id: number; media_id: string; permalink: string }[]>(
      `comment_strategy_checks?select=id,media_id,permalink&id=in.(${ids.join(",")})&permalink=not.is.null`,
    );
    const covers: Record<string, string | null> = {};
    for (let i = 0; i < rows.length; i += PARALLEL) {
      await Promise.all(
        rows.slice(i, i + PARALLEL).map(async (r) => {
          covers[r.id] = await resolveThumbnail({ platform: "instagram", post_id: r.media_id, post_url: r.permalink });
        }),
      );
    }
    return NextResponse.json({ covers });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "unavailable" }, { status: 502 });
  }
}
