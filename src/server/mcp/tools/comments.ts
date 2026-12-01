import { z } from "zod";
import { getBatchSets, getPastCommentSets, isUuid } from "@/lib/data/comments";
import { defineTool } from "@/server/mcp/registry";
import { cursorInput, fieldsInput, limitInput, listReply, stamp } from "@/server/mcp/tools/common";

/** The Comment Generator page (2026-12-01): which posts got custom comments, and the comments of one batch. */
export const pmComments = defineTool({
  name: "pm_comments",
  title: "Custom comments",
  description:
    "Custom comment sets from the Comment Generator page, newest first: the post (platform, account, content type and id), status (writing, drafted = ready, failed, ordered = bought on SocialFlared, delivered), how many comments, and the order (cost, Premium). With batch: the sets of one press of Generate, each with its comments in posting order, where each came from (copied, reworded or written from the source story's real comments) and her own reply.",
  pages: ["/comment-generator", "/comment-generator/batch/[id]"],
  input: {
    batch: z.string().optional().describe("A batch id from a set's batchId: return that batch's sets with their comments."),
    status: z.string().optional().describe("Only sets with this status, e.g. drafted, ordered or failed."),
    fields: fieldsInput,
    limit: limitInput,
    cursor: cursorInput,
  },
  run: async (args) => {
    if (args.batch) {
      if (!isUuid(args.batch)) return listReply({ tool: "pm_comments", view: "batch", ...stamp() }, [], args);
      const rows = await getBatchSets(args.batch);
      return listReply({ tool: "pm_comments", view: "batch", ...stamp() }, rows, args);
    }
    let rows = await getPastCommentSets();
    if (args.status) rows = rows.filter((r) => r.status === args.status);
    return listReply({ tool: "pm_comments", view: "history", ...stamp() }, rows, args);
  },
});
