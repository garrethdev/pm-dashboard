import { beforeEach, describe, expect, it, vi } from "vitest";

const sbRest = vi.fn();
vi.mock("@/lib/data/supabase", () => ({ sbRest: (path: string) => sbRest(path) }));

import { approvalItem, readApprovalsForBoard } from "@/lib/data/comment-replies";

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
        { id: 1, account_id: 7, posted_at: "2026-12-28T10:00:00Z" },
        { id: 2, account_id: 7, posted_at: "2026-12-27T10:00:00Z" },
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
