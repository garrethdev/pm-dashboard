import { z } from "zod";
import { getAnalyticsRun, getAnalyticsRuns, getRobotDays, parseRunId } from "@/lib/data/robot-reports";
import { getRobotUpdateStatus } from "@/lib/data/robot-updates";
import { getWarmupReportDiary } from "@/lib/data/warmup-reports";
import { getWarmupOverview } from "@/lib/data/warmup-overview";
import { getRunsOnDay } from "@/lib/data/warmup-runs";
import { getSessionsOnDay } from "@/lib/data/warmup-sessions";
import { defineTool } from "@/server/mcp/registry";
import { failure, reply } from "@/server/mcp/shape";
import { cursorInput, fieldsInput, limitInput, listReply, stamp } from "@/server/mcp/tools/common";

/** The Warmups page. Physical fleet only, as the page is. */
export const pmWarmups = defineTool({
  name: "pm_warmups",
  title: "Warmups",
  description:
    "Account warm-up on the physical fleet. view=overview: the Warmups page (each account's recent warmups, who did them, gaps and overdue accounts). view=runs: the warmup robot's runs on one day. view=sessions: every warmup session logged on one day, by hand or by the robot. view=diary: one robot report with its step-by-step diary, by report id (pm_account view=warmup_reports lists them). view=robot_updates: Settings > Robot updates, every published robot version newest first with its notes (the page's Changelog tab), which are installed, and whether the MacBook Air runs the newest (from its warmup reports). view=robot_days: the robot's plan each time it made one, newest first: its version, warmups, phones, the Friday analytics setting on the Air (null = never set, so no Friday analytics) and that day's analytics slots. view=analytics_runs: each phone's Friday analytics slot, newest first: finished, skipped or crashed, why, and each account's counts (posts, read, problems, uploaded, viewers). view=analytics_log: one analytics run with its step-by-step log, by run id.",
  pages: ["/warmups", "/settings/robot-updates", "/settings/robot-updates/changelog", "/settings/robot-updates/[version]"],
  input: {
    view: z
      .enum(["overview", "runs", "sessions", "diary", "robot_updates", "robot_days", "analytics_runs", "analytics_log"])
      .optional()
      .describe("overview (default), runs, sessions, diary, robot_updates, robot_days, analytics_runs or analytics_log."),
    day: z.number().int().min(-30).max(0).optional().describe("For runs and sessions: 0 is today, -1 yesterday."),
    id: z.string().optional().describe("For view=diary: the warmup report id. For view=analytics_log: the analytics run id."),
    fields: fieldsInput,
    limit: limitInput,
    cursor: cursorInput,
  },
  run: async (args) => {
    const view = args.view ?? "overview";
    const meta = { tool: "pm_warmups", view, fleet: "physical", ...stamp() };
    if (view === "overview") return reply(await getWarmupOverview(), meta);
    if (view === "robot_updates") {
      const s = await getRobotUpdateStatus();
      return reply({ ...s, installed: [...s.installed] }, meta);
    }
    if (view === "runs") return listReply(meta, await getRunsOnDay(args.day ?? 0), args, { day: args.day ?? 0 });
    if (view === "sessions") return listReply(meta, await getSessionsOnDay({}, args.day ?? 0), args, { day: args.day ?? 0 });
    if (view === "robot_days") return listReply(meta, await getRobotDays(100), args);
    if (view === "analytics_runs") return listReply(meta, await getAnalyticsRuns(100), args);
    if (view === "analytics_log") {
      const id = parseRunId(args.id);
      if (!id) return failure("pm_warmups", "view=analytics_log needs id, an analytics run id.");
      const run = await getAnalyticsRun(id);
      if (!run) return failure("pm_warmups", `No analytics run with id ${id}.`);
      return reply(run, meta);
    }
    if (!args.id) return failure("pm_warmups", "view=diary needs id.");
    const diary = await getWarmupReportDiary(args.id);
    if (!diary) return failure("pm_warmups", `No warmup report with id ${args.id}.`);
    return reply(diary, meta);
  },
});
