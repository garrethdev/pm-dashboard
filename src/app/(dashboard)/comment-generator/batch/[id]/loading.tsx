import { Skeleton } from "@/components/ui/skeleton";

export default function CommentBatchLoading() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold tracking-[-0.02em]">Custom comments</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <Skeleton key={i} className="h-[460px] w-full rounded-[20px]" />
        ))}
      </div>
    </div>
  );
}
