import { Suspense } from "react";
import { DashCard } from "@/components/ui/card";
import { CommentGeneratorView } from "@/components/comments/comment-generator-view";
import { getPastCommentSets } from "@/lib/data/comments";
import { upstreamMessage } from "@/lib/data/upstream-error";
import CommentGeneratorLoading from "./loading";

/** Read on every visit: a set changes while people work on it, so nothing here is cached. */
export const dynamic = "force-dynamic";

/** The `try` guards the read only — see the note in accounts/page.tsx. */
async function CommentGeneratorLive() {
  let sets;
  try {
    sets = await getPastCommentSets();
  } catch (err) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Generator</h1>
        <DashCard title="Posts with custom comments">
          <p className="text-sm text-text-muted">{upstreamMessage(err, "The comment sets")}</p>
        </DashCard>
      </div>
    );
  }
  return <CommentGeneratorView sets={sets} />;
}

/**
 * Comment Generator (asked for in a session on 2026-12-01): custom comments
 * for posted posts, built from the real comments under each post's source
 * story, and bought on SocialFlared. Both fleets, everyone signed in.
 */
export default function CommentGeneratorPage() {
  return (
    <Suspense fallback={<CommentGeneratorLoading />}>
      <CommentGeneratorLive />
    </Suspense>
  );
}
