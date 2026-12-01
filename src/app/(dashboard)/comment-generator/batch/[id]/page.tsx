import { notFound } from "next/navigation";
import { DashCard } from "@/components/ui/card";
import { BatchView } from "@/components/comments/batch-view";
import { getBatchSets, isUuid } from "@/lib/data/comments";
import { upstreamMessage } from "@/lib/data/upstream-error";

export const dynamic = "force-dynamic";

/** One press of Generate: its posts' comments, filling in as the writer finishes each one. */
export default async function CommentBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  let sets;
  try {
    sets = await getBatchSets(id);
  } catch (err) {
    return (
      <DashCard title="Custom comments">
        <p className="text-sm text-text-muted">{upstreamMessage(err, "The comment sets")}</p>
      </DashCard>
    );
  }
  if (sets.length === 0) notFound();
  return <BatchView batchId={id} initial={sets} />;
}
