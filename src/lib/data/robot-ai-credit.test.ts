import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { robotAiCreditItem } from "@/lib/data/notifications";
import { aiCreditOut } from "@/lib/data/robot-ai-credit";
import { SESSION_TARGET_MINUTES, TIKTOK_SESSION_TARGET_MINUTES } from "@/lib/data/warmup-sessions";

/** The warmups of 22 December that asked Claude, newest first. */
const ASKED = [
  { id: "1139", startedAt: "2026-12-22T19:56:27Z" },
  { id: "1138", startedAt: "2026-12-22T19:52:49Z" },
  { id: "1132", startedAt: "2026-12-22T18:09:36Z" },
  { id: "1130", startedAt: "2026-12-22T17:32:32Z" },
];

describe("the robot's AI out of credit (2026-12-23)", () => {
  it("counts from the first warmup refused, up to the newest", () => {
    expect(aiCreditOut(ASKED, new Set(["1139", "1138", "1132"]))).toEqual({
      since: "2026-12-22T18:09:36Z",
      sinceReportId: "1132",
      lastAt: "2026-12-22T19:56:27Z",
      warmups: 3,
    });
  });

  it("says nothing once the newest warmup's AI answered, whatever came before", () => {
    expect(aiCreditOut(ASKED, new Set(["1138", "1132"]))).toBeNull();
    expect(aiCreditOut(ASKED, new Set())).toBeNull();
    expect(aiCreditOut([], new Set())).toBeNull();
  });

  it("every warmup read was refused: from the oldest of them", () => {
    expect(aiCreditOut(ASKED, new Set(ASKED.map((r) => r.id)))).toMatchObject({ sinceReportId: "1130", warmups: 4 });
  });

  it("is one red item in the bell, the same one while it lasts", () => {
    const item = robotAiCreditItem(aiCreditOut(ASKED, new Set(["1139", "1138", "1132"]))!);
    expect(item).toMatchObject({ severity: "critical", category: "Robot", title: "The robot's AI is out of credit", href: "/warmups" });
    expect(item.body).toContain("Since Dec 22, 1:09 pm ET, 3 warmups");
    expect(robotAiCreditItem(aiCreditOut(ASKED.slice(1), new Set(["1138", "1132"]))!).id).toBe(item.id);
  });
});

describe("the done lines in the database view", () => {
  it("are the ones the dashboard uses", () => {
    const sql = readFileSync("supabase/migrations/20261223060000_warmup_done_at_8.sql", "utf8");
    expect(sql).toContain(`then ${TIKTOK_SESSION_TARGET_MINUTES} else ${SESSION_TARGET_MINUTES} end) AS target`);
  });
});
