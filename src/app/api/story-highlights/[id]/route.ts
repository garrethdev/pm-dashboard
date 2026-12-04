import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { INVENTORY_TAG, TODO_TAG } from "@/lib/data/cache";
import { actingUserEmail, auditLog } from "@/lib/data/writes";
import { StoryWriteError, getStory, markStory, type StoryAction } from "@/lib/data/story-highlights";

/**
 * POST /api/story-highlights/:contentId — a Story/Highlight card ticked on the
 * To-do. `posted` (posted as a story and added to highlights), `skip` (it did
 * not go up: back on the shelf) or `undo` (a wrong tap on Posted).
 *
 * A retry that asks for what the row already says is answered ok, so Try
 * again cannot save twice; anything else that finds the row moved on is
 * refused with 409 rather than overwriting somebody else's answer.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;

  const { id } = await params;
  if (!/^SH-\d{8}-[A-Za-z0-9]+$/.test(id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });

  let body: { action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const action = body.action as StoryAction;
  if (!["posted", "skip", "undo"].includes(action)) {
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  }

  try {
    const row = await getStory(id);
    if (!row) return NextResponse.json({ error: "That story is no longer on the list." }, { status: 404 });

    const alreadyThere =
      (action === "posted" && row.posting_status === "posted") ||
      (action === "undo" && row.posting_status === "queued") ||
      (action === "skip" && row.posting_status === "unplaced");
    if (alreadyThere) return NextResponse.json({ ok: true, story: row, alreadyThere: true });

    const userEmail = await actingUserEmail();
    const story = await markStory(id, action, userEmail);
    await auditLog({
      userEmail,
      action: `story_${action}`,
      target: id,
      oldValue: { status: row.posting_status, account_id: row.account_id, due_date: row.due_date },
      newValue: { status: story.posting_status, account_id: story.account_id, due_date: story.due_date },
    });
    revalidateTag(TODO_TAG, { expire: 0 });
    revalidateTag(INVENTORY_TAG, { expire: 0 });
    return NextResponse.json({ ok: true, story });
  } catch (err) {
    if (err instanceof StoryWriteError) return NextResponse.json({ error: err.message }, { status: err.status });
    return NextResponse.json({ error: err instanceof Error ? err.message : "saving failed" }, { status: 502 });
  }
}
