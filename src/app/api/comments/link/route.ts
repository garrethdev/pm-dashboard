import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getCommentSet, isUuid, linkPlatform } from "@/lib/data/comments";
import { saveCommentSetLink } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comments/link — `{ setId, postUrl }`. Adds the post's link to a
 * set written before it was known (2026-12-02: a post can be out before
 * anyone marks it posted on the To-do). The link must be from the set's own
 * platform; a link already on the set is never replaced.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { setId?: unknown; postUrl?: unknown } | null;
  if (!isUuid(body?.setId)) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
  const link = typeof body?.postUrl === "string" ? body.postUrl.trim() : "";
  try {
    const set = await getCommentSet(body.setId);
    if (!set) return NextResponse.json({ error: "No such comment set." }, { status: 404 });
    if (set.postUrl) return NextResponse.json({ error: "This post already has its link." }, { status: 409 });
    if (linkPlatform(link) !== set.platform) {
      const name = set.platform === "tiktok" ? "a TikTok" : set.platform === "facebook" ? "a Facebook" : "an Instagram";
      return NextResponse.json({ error: `That is not ${name} post link.` }, { status: 400 });
    }
    const by = await actingUserEmail();
    await saveCommentSetLink(body.setId, link);
    await auditLog({ userEmail: by, action: "comments_link", target: `set ${body.setId}`, newValue: { postUrl: link } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The link could not be saved" }, { status: 502 });
  }
}
