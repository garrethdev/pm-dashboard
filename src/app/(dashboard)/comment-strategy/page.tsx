import { Suspense } from "react";
import { DashCard } from "@/components/ui/card";
import { CommentStrategyView } from "@/components/comment-strategy/comment-strategy-view";
import {
  getCommentStrategySettings,
  getFirstHourChecks,
  getPickedResults,
  getReplyPosts,
  getTopComments,
  getScorecard,
  getTypeComparison,
  getWinners,
  type PickedResult,
  type ReplyPost,
  type ScoreRow,
  type TopComment,
  type TypeComparison,
} from "@/lib/data/comment-strategy";
import { getCommentWeek, type CommentWeek } from "@/lib/data/comment-week";
import { commentVideos, type CommentVideo } from "@/lib/data/comment-videos";
import { upstreamMessage } from "@/lib/data/upstream-error";
import CommentStrategyLoading from "./loading";

/** Read on every visit: a post turns from waiting to checked while the page is open. */
export const dynamic = "force-dynamic";

async function CommentStrategyLive() {
  let data;
  try {
    data = await Promise.all([getCommentStrategySettings(), getFirstHourChecks()]);
  } catch (err) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Strategy</h1>
        <DashCard title="First-hour checks">
          <p className="text-sm text-text-muted">{upstreamMessage(err, "The first-hour checks")}</p>
        </DashCard>
      </div>
    );
  }
  const [settings, checks] = data;
  // Its own read: the first-hour checks still show when this one fails.
  let results: { rows: PickedResult[] } | { error: string };
  try {
    results = { rows: await getPickedResults() };
  } catch (err) {
    results = { error: upstreamMessage(err, "The picked posts") };
  }
  let replies: ReplyPost[] | { error: string };
  try {
    replies = await getReplyPosts();
  } catch (err) {
    replies = { error: upstreamMessage(err, "The comment replies") };
  }
  const [top, comparison, videos, week, score] = await Promise.all([
    getTopComments().catch((err): { error: string } => ({ error: upstreamMessage(err, "The top comments") })),
    getTypeComparison().catch((err): { error: string } => ({ error: upstreamMessage(err, "The comparison") })),
    getWinners()
      .then((winners) => ("error" in results ? results : commentVideos(results.rows, winners, settings.buyingOn)))
      .catch((err): { error: string } => ({ error: upstreamMessage(err, "The top picks") })),
    getCommentWeek().catch((err): { error: string } => ({ error: upstreamMessage(err, "This week's orders") })),
    getScorecard().catch((err): { error: string } => ({ error: upstreamMessage(err, "The scorecard") })),
  ]) satisfies [TopComment[] | { error: string }, TypeComparison[] | { error: string }, CommentVideo[] | { error: string }, CommentWeek | { error: string }, ScoreRow[] | { error: string }];
  return <CommentStrategyView settings={settings} checks={checks} results={results} replies={replies} top={top} comparison={comparison} videos={videos} week={week} score={score} />;
}

/**
 * Comment Strategy (plan: docs/COMMENT-STRATEGY-PLAN.md, decided by Czedrick
 * 2026-12-18). Group 1: every Instagram post's first hour, and the day's
 * picks. Groups 2 to 4: each picked post's comments, bought and landed, and
 * its views a day and a week later, and the videos answering the planted
 * comments (CS-10). The Comment Generator stays the by-hand
 * tool, reached from here.
 */
export default function CommentStrategyPage() {
  return (
    <Suspense fallback={<CommentStrategyLoading />}>
      <CommentStrategyLive />
    </Suspense>
  );
}
