"use client";

import { useEffect, useState } from "react";
import { CtaButton } from "@/components/ui/cta-button";
import Link from "next/link";
import { BarChart3, ExternalLink, Film, Play } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { DashCard } from "@/components/ui/card";
import { FilterPills } from "@/components/ui/filter-pills";
import { Skeleton } from "@/components/ui/skeleton";
import { InstagramIcon, TikTokIcon } from "@/components/ui/brand-icons";
import { FacebookLogo } from "@/components/ui/icons";
import { type Platform, handleLabel } from "@/lib/platform";

interface TopPost {
  platform: Platform;
  account: string;
  displayName: string | null;
  postId: string;
  postUrl: string;
  views: number | null;
  engagement: number | null;
  postedAt: string;
  caption: string | null;
  thumbnailUrl: string | null;
}

type Range = "week" | "month" | "all";

function fmt(n: number | null): string {
  if (n === null) return "—";
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function PostThumb({ post }: { post: TopPost }) {
  return (
    <Link
      href={post.postUrl as never}
      target="_blank"
      rel="noreferrer"
      className="group relative flex aspect-[9/16] flex-col justify-end overflow-hidden rounded-nested border border-border bg-card-raised"
    >
      {post.thumbnailUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- oEmbed URLs, many CDN subdomains
        <img
          src={post.thumbnailUrl}
          alt={post.caption ?? post.account}
          className="absolute inset-0 size-full object-cover transition-transform group-hover:scale-105"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-linear-135 from-card-raised to-card">
          <Play className="size-8 text-text-muted" />
        </div>
      )}
      <div className="absolute inset-0 bg-linear-0 from-black/80 via-black/10 to-transparent" />

      <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-white text-black shadow">
        {post.platform === "tiktok" ? (
          <TikTokIcon className="size-3" />
        ) : post.platform === "facebook" ? (
          <FacebookLogo className="size-3" />
        ) : (
          <InstagramIcon className="size-3" />
        )}
      </span>
      <div className="relative z-10 flex items-center gap-1 p-2 text-white">
        <ExternalLink className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
        <div className="min-w-0">
          <div className="text-sm font-semibold tnum leading-none">{fmt(post.views)} views</div>
          <div className="truncate text-[10px] text-white/70">{handleLabel(post.platform, post.account, post.displayName)}</div>
        </div>
      </div>
    </Link>
  );
}

/**
 * `platform` is the Analytics page's own selector, passed down rather than
 * duplicated: two platform switchers on one screen that disagreed would be
 * worse than none (Garreth 2026-09-06).
 */
export function TopPostsCard({
  className,
  platform = "all",
}: {
  className?: string;
  platform?: "all" | "tiktok" | "instagram" | "facebook";
}) {
  const [range, setRange] = useState<Range>("week");
  const [posts, setPosts] = useState<TopPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Clearing to null IS the loading state — the card shows a skeleton while
    // posts is null. It has to happen when the range changes, before the fetch
    // that replaces it, or the old range's posts sit there looking current.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPosts(null);
    setError(null);
    fetch(`/api/top-posts?range=${range}&platform=${platform}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) setError(d.error);
        setPosts(d.posts ?? []);
      })
      .catch(() => !cancelled && setError("Couldn't load top posts"));
    return () => {
      cancelled = true;
    };
  }, [range, platform]);

  return (
    <DashCard
      title={
        platform === "tiktok"
          ? "TikTok top posts"
          : platform === "instagram"
            ? "Instagram top posts"
            : platform === "facebook"
              ? "Facebook top posts"
              : "Top posts"
      }
      className={className}
      toolbar={
        <FilterPills
          value={range}
          onChange={setRange}
          options={[
            { value: "week", label: "This Week" },
            { value: "month", label: "This Month" },
            { value: "all", label: "All Time" },
          ]}
        />
      }
      headerAction={
        // Smaller on a phone. SpecularButton bakes its padding and font into a
        // fixed `size`, so the phone values have to override rather than
        // replace them — hence `max-sm:` plus `!`. Desktop keeps `sm`.
        <CtaButton
          href={`/analytics/analysis?range=${range}`}
          className="max-sm:px-3! max-sm:py-1.5! max-sm:text-xs!"
        >
          <BarChart3 className="size-3.5 max-sm:size-3" />
          View analysis
        </CtaButton>
      }
    >
      <div className="flex flex-col gap-4">
        {error && <p className="text-sm text-text-muted">{error}</p>}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {posts === null
            ? Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="aspect-[9/16] rounded-nested" />
              ))
            : posts.length > 0
              ? posts.map((p) => <PostThumb key={p.postId} post={p} />)
              : (
                // The shared empty state (Garreth, 2026-09-23).
                <EmptyState icon={Film} compact className="col-span-full">
                  No posts found for this range
                </EmptyState>
              )}
        </div>
      </div>
    </DashCard>
  );
}
