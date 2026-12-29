import { beforeEach, describe, expect, it, vi } from "vitest";

const sbRest = vi.fn();
vi.mock("@/lib/data/supabase", () => ({ sbRest: (path: string) => sbRest(path) }));

import { approvalItem, dueDayLabel, readApprovalsForBoard, readReplyVideosForBoard, replyVideoItem } from "@/lib/data/comment-replies";

const NOW = new Date("2026-12-28T15:00:00Z");
const set = (id: string, status: string, decided_at: string | null, check: number) => ({ id, post_url: `https://instagram.com/p/${id}`, status, decided_at, strategy_check_id: check });

describe("comments to approve on the To-do", () => {
  beforeEach(() => {
    sbRest.mockReset();
    sbRest.mockImplementation(async (path: string) => {
      if (path.startsWith("comment_sets?")) {
        return [set("a", "drafted", null, 1), set("b", "drafted", null, 2), set("c", "skipped", "2026-12-28T14:00:00Z", 1)];
      }
      if (path.startsWith("comment_set_items?")) {
        return ["a", "b", "c"].flatMap((s) => [
          { set_id: s, kind: "real", text: `one ${s}`, position: 1 },
          { set_id: s, kind: "her_reply", text: `reply ${s}`, position: 2 },
        ]);
      }
      return [
        { id: 1, account_id: "7", comments_from: "2026-12-28T10:00:00Z" },
        { id: 2, account_id: "7", comments_from: "2026-12-27T10:00:00Z" },
      ];
    });
  });

  it("drops a waiting set once its post is a day old, keeps decided ones", async () => {
    const rows = await readApprovalsForBoard("2026-12-28T05:00:00Z", NOW);
    expect(rows.map((r) => [r.setId, r.status])).toEqual([
      ["a", "todo"],
      ["c", "skipped"],
    ]);
    expect(rows[0].closesAt).toBe("2026-12-29T10:00:00.000Z");
  });

  it("makes the item: due by the window's end, ticked when decided", async () => {
    const [a] = await readApprovalsForBoard("2026-12-28T05:00:00Z", NOW);
    const item = approvalItem(a, () => "10:00");
    expect(item).toMatchObject({ id: "caa", kind: "approve", due: "By 10:00", status: "todo" });
    expect(item.approve?.comments).toHaveLength(2);
    const done = approvalItem({ ...a, status: "approved", decidedAt: "2026-12-28T14:00:00Z" }, () => "09:00");
    expect(done).toMatchObject({ status: "logged", doneAt: "09:00" });
  });
});

describe("reply videos on the To-do (CS-10)", () => {
  const reply = (id: number, lane: string, content_id: string, status = "made", done_at: string | null = null) => ({
    id, account_id: "7", lane, post_url: "https://instagram.com/reel/X", comment_text: `comment ${id}`,
    due_by: "2026-12-25T13:00:00Z", status, content_id, done_at,
  });
  beforeEach(() => {
    sbRest.mockReset();
    sbRest.mockImplementation(async (path: string) => {
      if (path.startsWith("comment_reply_posts?")) {
        return [reply(1, "story_wall_video", "SW-9"), reply(2, "divorce_recovery", "DR-1"), reply(3, "story_wall_video", "SW-10", "posted", "2026-12-21T15:00:00Z")];
      }
      return [
        { content_type: "story_wall_video", content_id: "SW-9", media_url: "https://x/v.mp4", media_urls: null, caption: "cap", music_label: " Song " },
        // A lane row of another lane with the same id is not this reply's.
        { content_type: "rules_list_video", content_id: "DR-1", media_url: "https://x/r.mp4", media_urls: null, caption: null, music_label: null },
        { content_type: "story_wall_video", content_id: "SW-10", media_url: "https://x/w.mp4", media_urls: null, caption: null, music_label: null },
      ];
    });
  });

  it("lists made replies whose media is there, from their own lane", async () => {
    const rows = await readReplyVideosForBoard("2026-12-21T05:00:00Z");
    expect(rows.map((r) => r.id)).toEqual([1, 3]);
    expect(rows[0]).toMatchObject({ caption: "cap", media: ["https://x/v.mp4"], song: "Song", comment: "comment 1" });
  });

  it("makes the item: due by the day, a video reply, ticked when posted", async () => {
    const [open, posted] = await readReplyVideosForBoard("2026-12-21T05:00:00Z");
    const item = replyVideoItem(open, () => "10:00");
    expect(item).toMatchObject({ id: "cv1", kind: "reply", label: "Reply with a video", due: "By Dec 25", status: "todo" });
    expect(item.reply).toEqual({ comment: "comment 1", text: "cap", postUrl: "https://instagram.com/reel/X", video: true });
    expect(item.doneAt).toBeUndefined();
    expect(replyVideoItem(posted, () => "10:00")).toMatchObject({ status: "logged", doneAt: "10:00" });
  });

  it("reads the due day in New York", () => {
    expect(dueDayLabel("2026-12-26T03:00:00Z")).toBe("By Dec 25");
  });
});
