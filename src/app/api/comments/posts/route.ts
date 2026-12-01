import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getCommentPostList } from "@/lib/data/comments";

/** GET /api/comments/posts — the posts of the last 3 days and the To-do's upcoming ones, for the Generate list. */
export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  try {
    return NextResponse.json({ posts: await getCommentPostList() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The posts could not be read" }, { status: 502 });
  }
}
