import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getCommentSet, isUuid } from "@/lib/data/comments";

/** GET /api/comments/sets/:id — one set with its comments, for the window on the main page. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  try {
    const set = await getCommentSet(id);
    if (!set) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
    return NextResponse.json({ set });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The comments could not be read" }, { status: 502 });
  }
}
