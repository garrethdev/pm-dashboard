import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { COMMENT_COUNT, MAX_POSTS_PER_BATCH, isCommentPlatform, type PickedPost } from "@/lib/data/comments";
import { requestCommentSets, wakeCommentWriter } from "@/lib/data/comment-writes";
import { actingUserEmail, auditLog } from "@/lib/data/writes";

/**
 * POST /api/comments/generate — `{ posts, count }` from the Generate
 * window. Queues a comment set for each post under one new batch, wakes the
 * n8n writer, and returns `{ batchId }` for the batch page.
 */
export async function POST(req: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as { posts?: unknown; count?: unknown } | null;
  const count =
    typeof body?.count === "number" && Number.isInteger(body.count)
      ? Math.max(COMMENT_COUNT.min, Math.min(COMMENT_COUNT.max, body.count))
      : COMMENT_COUNT.default;
  const raw = Array.isArray(body?.posts) ? body.posts : [];
  const posts: PickedPost[] = [];
  for (const p of raw as Record<string, unknown>[]) {
    if (!p || !isCommentPlatform(p.platform)) continue;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);
    const contentType = str(p.contentType);
    const contentId = str(p.contentId);
    const postId = str(p.postId);
    const account = str(p.account);
    const postedAt = str(p.postedAt);
    if (!contentType || !contentId || !postId || !account || !postedAt) continue;
    posts.push({
      platform: p.platform,
      postId,
      postUrl: str(p.postUrl),
      account,
      geelarkProfile: str(p.geelarkProfile),
      contentType,
      contentId,
      postedAt,
      count,
    });
  }
  if (posts.length === 0) return NextResponse.json({ error: "Pick at least one post." }, { status: 400 });
  if (posts.length > MAX_POSTS_PER_BATCH) {
    return NextResponse.json({ error: `Pick at most ${MAX_POSTS_PER_BATCH} posts at a time.` }, { status: 400 });
  }

  try {
    const by = await actingUserEmail();
    const batchId = await requestCommentSets(posts, by);
    const woke = await wakeCommentWriter();
    await auditLog({ userEmail: by, action: "comments_generate", target: `batch ${batchId}`, newValue: { posts: posts.length } });
    return NextResponse.json({ batchId, woke });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The comments could not be queued" }, { status: 502 });
  }
}
