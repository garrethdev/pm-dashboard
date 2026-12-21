import { Suspense } from "react";
import { DashCard } from "@/components/ui/card";
import { CommentStrategyView } from "@/components/comment-strategy/comment-strategy-view";
import { getCommentStrategySettings, getFirstHourChecks } from "@/lib/data/comment-strategy";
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
  return <CommentStrategyView settings={settings} checks={checks} />;
}

/**
 * Comment Strategy (plan: docs/COMMENT-STRATEGY-PLAN.md, decided by Czedrick
 * 2026-12-18). Group 1: every Instagram post's first hour, and the day's
 * picks. The Comment Generator stays the by-hand tool, reached from here.
 */
export default function CommentStrategyPage() {
  return (
    <Suspense fallback={<CommentStrategyLoading />}>
      <CommentStrategyLive />
    </Suspense>
  );
}
