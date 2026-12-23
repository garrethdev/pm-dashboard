import { PostingCard } from "@/components/dashboard/posting-card";
import { DashCard } from "@/components/ui/card";
import { getPostingProgress } from "@/lib/data/posting-progress";
import { upstreamMessage } from "@/lib/data/upstream-error";

/** The Posting card with its first answer read on the server. */
export async function PostingCardLive() {
  let progress;
  try {
    progress = await getPostingProgress();
  } catch (err) {
    return (
      <DashCard title="Posting">
        <p className="text-sm text-text-muted">{upstreamMessage(err, "Supabase")}</p>
      </DashCard>
    );
  }
  return <PostingCard initial={progress} />;
}
