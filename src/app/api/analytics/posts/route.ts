import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getFleet } from "@/lib/fleet-server";
import { PLATFORM_KEYS, type PlatformKey } from "@/lib/data/analytics";
import { getAllPosts } from "@/lib/data/all-posts";
import { parseRange, toCsv } from "@/lib/data/all-posts-rules";

/**
 * GET /api/analytics/posts?from=2026-12-01&to=2026-12-07&platform=all
 * — every post in the range, for the Analytics page's All posts card.
 * Add `&format=csv` for the same rows as a download (Garreth 2026-12-09).
 * Dates are New York calendar days, both ends included.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const platform = url.searchParams.get("platform") ?? "all";
  const csv = url.searchParams.get("format") === "csv";

  const range = parseRange(from, to);
  if (!range.ok) return NextResponse.json({ error: range.error }, { status: 400 });
  if (!(PLATFORM_KEYS as string[]).includes(platform)) {
    return NextResponse.json({ error: "invalid platform" }, { status: 400 });
  }

  try {
    const posts = await getAllPosts(from!, to!, platform as PlatformKey, await getFleet());
    if (!csv) return NextResponse.json({ posts });
    const name = `posts_${platform}_${from}_to_${to}.csv`;
    return new Response(toCsv(posts), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "The posts did not load" },
      { status: 502 },
    );
  }
}
