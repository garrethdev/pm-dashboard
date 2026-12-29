import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { commentSetItems } from "@/lib/data/notifications";

const NOW = new Date("2026-12-29T12:00:00Z");

describe("the bell's comment items", () => {
  it("says nothing when nothing waits", () => expect(commentSetItems({ toApprove: [], failed: [] }, NOW)).toEqual([]));

  it("counts the sets to approve and names the first deadline", () => {
    const [item] = commentSetItems(
      { toApprove: [{ id: "b", closesAt: "2026-12-30T03:00:00Z" }, { id: "a", closesAt: "2026-12-29T22:17:00Z" }], failed: [] },
      NOW,
    );
    expect(item).toMatchObject({ title: "2 posts waiting for comment approval", body: "Approve the first by Dec 29, 5:17 pm ET", href: "/todo" });
    expect(item!.markKeys).toEqual(["comments_to_approve:a", "comments_to_approve:b"]);
  });

  it("names the account whose comments could not be written", () => {
    const [item] = commentSetItems({ toApprove: [], failed: [{ id: "x", account: "heyheyjenks" }] }, NOW);
    expect(item).toMatchObject({ title: "Comments not written for 1 post", href: "/comment-strategy" });
    expect(item!.body).toContain("heyheyjenks");
  });
});
