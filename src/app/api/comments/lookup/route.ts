import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { LookupRefused, lookupPostByLink } from "@/lib/data/comment-lookup";

/**
 * GET /api/comments/lookup?url=… — a pasted post link that is not in the
 * Generate list yet, read live (1 ScrapeCreators credit) and returned as a list
 * row when it is one of our posts (2026-12-02). Saves nothing.
 */
export async function GET(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const url = new URL(req.url).searchParams.get("url")?.trim() ?? "";
  if (!url || url.length > 500) return NextResponse.json({ error: "Paste an Instagram or TikTok post link." }, { status: 400 });
  try {
    return NextResponse.json({ post: await lookupPostByLink(url) });
  } catch (err) {
    if (err instanceof LookupRefused) return NextResponse.json({ error: err.message }, { status: 404 });
    return NextResponse.json({ error: err instanceof Error ? err.message : "The post could not be looked up" }, { status: 502 });
  }
}
