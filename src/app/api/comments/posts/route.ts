import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getCommentPosts } from "@/lib/data/comments";

/** GET /api/comments/posts — the posted posts of the last week, for the Generate window. */
export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  try {
    return NextResponse.json({ posts: await getCommentPosts() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The posts could not be read" }, { status: 502 });
  }
}
