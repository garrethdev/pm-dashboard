import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors CommentStrategyView: the title and the Comment Generator button, then the list. */
export default function CommentStrategyLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex min-h-9 items-center justify-between">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">Comment Strategy</h1>
        <Skeleton className="h-9 w-48 rounded-full" />
      </div>
      <Skeleton className="h-[420px] w-full rounded-[20px]" />
    </div>
  );
}
