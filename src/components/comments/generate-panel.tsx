"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, SlidersHorizontal, Sparkle } from "@/components/ui/icons";
import { DashCard } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { SearchInput } from "@/components/ui/search-input";
import { Stepper } from "@/components/ui/stepper";
import { Dropdown } from "@/components/ui/dropdown";
import { FilterPills } from "@/components/ui/filter-pills";
import { cycleSort, type SortDir } from "@/components/ui/sort-button";
import { StatusPill } from "@/components/ui/pill";
import { formatEtDate } from "@/lib/data/format";
import { COMMENT_COUNT } from "@/lib/comment-count";
import { looksLikeLink, postLinkKey } from "@/lib/post-link";
import type { CommentPost } from "@/lib/data/comments";
import { Modal, PhoneBadge, SortHeader, accountLabel, compact, contentTypeLabel } from "./shared";

const MAX = 30;

type SortKey = "date" | "views" | "engagement";
const key = (p: CommentPost) => `${p.platform}:${p.postId}`;
/** A post whose comments were bought keeps them: it cannot be picked again. */
const bought = (p: CommentPost) => p.setStatus === "ordered" || p.setStatus === "delivered";
const PLATFORMS: { value: "" | CommentPost["platform"]; label: string }[] = [
  { value: "", label: "All" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "facebook", label: "Facebook" },
];

/**
 * The Generate section (2026-12-01; a window at first, a section above
 * Generation History after the first look). Every post from the last week with
 * its numbers. Platform and phone are dropdowns, the account is a search by
 * handle or name, and the Date, Views and Engagement labels sort their columns.
 * One post is generated from its own button, several from the ticks.
 */
export function GeneratePanel() {
  const router = useRouter();
  const [posts, setPosts] = useState<CommentPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState<"" | CommentPost["platform"]>("");
  const [phone, setPhone] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>({ key: "date", dir: "desc" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Pressing Generate asks how many comments first (10 unless changed).
  const [asking, setAsking] = useState<CommentPost[] | null>(null);
  const [count, setCount] = useState<number>(COMMENT_COUNT.default);
  const headerBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/comments/posts", { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setPosts(body.posts as CommentPost[]);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "The posts could not be read");
      });
    return () => controller.abort();
  }, []);

  // A pasted link that is not in the list is looked up live (2026-12-02): Instagram posts arrive only when
  // the Analysis Engine runs, so a fresh one can be missing. One lookup per link, kept for the visit.
  const [lookups, setLookups] = useState<Record<string, { state: "loading" } | { state: "error"; message: string } | { state: "done" }>>({});
  const pastedKey = looksLikeLink(search) ? postLinkKey(search) : null;
  const onSearch = (value: string) => {
    setSearch(value);
    const k = looksLikeLink(value) ? postLinkKey(value) : null;
    if (!posts || !k || lookups[k] || posts.some((p) => postLinkKey(p.postUrl) === k)) return;
    setLookups((cur) => ({ ...cur, [k]: { state: "loading" } }));
    fetch(`/api/comments/lookup?url=${encodeURIComponent(value.trim())}`, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        const found = body.post as CommentPost;
        setPosts((cur) => (cur && !cur.some((p) => key(p) === key(found)) ? [found, ...cur] : cur));
        setLookups((cur) => ({ ...cur, [k]: { state: "done" } }));
      })
      .catch((err: unknown) => {
        setLookups((cur) => ({ ...cur, [k]: { state: "error", message: err instanceof Error ? err.message : "The post could not be looked up" } }));
      });
  };
  const lookup = pastedKey ? lookups[pastedKey] : undefined;

  const phones = useMemo(() => [...new Set((posts ?? []).map((p) => p.phone).filter((v): v is string => !!v))].sort(), [posts]);

  const rows = useMemo(() => {
    // A pasted post link finds that post (2026-12-02); anything else searches the handle and the account's name.
    const linkKey = looksLikeLink(search) ? postLinkKey(search) : null;
    const q = linkKey ? "" : search.trim().toLowerCase().replace(/^@/, "");
    let list = (posts ?? []).filter(
      (p) =>
        (!platform || p.platform === platform) &&
        (!phone || p.phone === phone) &&
        (linkKey ? postLinkKey(p.postUrl) === linkKey : !q || p.account.toLowerCase().includes(q) || (p.displayName ?? "").toLowerCase().includes(q)),
    );
    if (sort) {
      const v = (p: CommentPost) =>
        sort.key === "date" ? new Date(p.postedAt).getTime() : sort.key === "views" ? p.views : p.engagement;
      list = [...list].sort((a, b) => {
        const x = v(a), y = v(b);
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return sort.dir === "desc" ? y - x : x - y;
      });
    }
    return list;
  }, [posts, platform, phone, search, sort]);

  // The header box: ticked when every pickable post shown is ticked, a dash when some are.
  // Clicking it clears the shown ticks when any are set, and otherwise ticks the shown posts (up to 30).
  const pickable = rows.filter((p) => !bought(p));
  const shownTicked = pickable.filter((p) => picked.has(key(p))).length;
  const allTicked = pickable.length > 0 && shownTicked === pickable.length;
  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = shownTicked > 0 && !allTicked;
  }, [shownTicked, allTicked]);
  const toggleAll = () =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (shownTicked > 0) pickable.forEach((p) => next.delete(key(p)));
      else for (const p of pickable) { if (next.size >= MAX) break; next.add(key(p)); }
      return next;
    });

  const toggle = (p: CommentPost) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(key(p))) next.delete(key(p));
      else if (next.size < MAX) next.add(key(p));
      return next;
    });

  const generate = async (list: CommentPost[], n: number) => {
    if (!list.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/comments/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          posts: list.map((p) => ({
            platform: p.platform,
            postId: p.postId,
            postUrl: p.postUrl,
            account: p.account,
            geelarkProfile: p.geelarkProfile,
            contentType: p.contentType,
            contentId: p.contentId,
            postedAt: p.postedAt,
          })),
          count: n,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      router.push(`/comment-generator/batch/${body.batchId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The comments could not be started");
      setBusy(false);
    }
  };

  const pickedPosts = (posts ?? []).filter((p) => picked.has(key(p)));
  const sortBy = (k: SortKey) => setSort((s) => cycleSort(s, k));

  return (
    <DashCard title="Look for a post">
      <div className="flex flex-wrap items-center gap-2">
        {/* One Filters button, as on Accounts and Reports. */}
        <Dropdown label="Filters" icon={<SlidersHorizontal className="size-3.5" />} badge={(platform ? 1 : 0) + (phone ? 1 : 0)}>
          {() => (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium tracking-wider text-text-muted uppercase">Platform</span>
                <FilterPills value={platform} onChange={setPlatform} options={PLATFORMS} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium tracking-wider text-text-muted uppercase">Phone</span>
                <FilterPills value={phone} onChange={setPhone} options={[{ value: "", label: "All" }, ...phones.map((p) => ({ value: p, label: p }))]} />
              </div>
            </div>
          )}
        </Dropdown>
        <SearchInput value={search} onChange={onSearch} placeholder="Search accounts or paste a post link" className="min-w-48 flex-1" />
        <button
          type="button"
          disabled={!picked.size || busy}
          onClick={() => setAsking(pickedPosts)}
          className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-black transition-opacity disabled:opacity-40"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkle className="size-4" />}
          Generate{picked.size ? ` for ${picked.size}` : ""}
        </button>
      </div>

      {error && <p className="rounded-nested bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {posts === null && !error ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-text-muted">
          <Loader2 className="size-4 animate-spin" /> Loading posts
        </div>
      ) : rows.length === 0 ? (
        lookup?.state === "loading" ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-text-muted">
            <Loader2 className="size-4 animate-spin" /> Looking up this post
          </div>
        ) : (
          <p className="py-16 text-center text-sm text-text-muted">
            {lookup?.state === "error" ? lookup.message : looksLikeLink(search) ? "No post with that link." : "No posts match."}
          </p>
        )
      ) : (
        <div className="mt-5 max-h-[560px] overflow-auto">
          <table className="w-full min-w-[860px] table-fixed text-sm [&_td]:px-2 [&_th]:px-2">
            {/* Account, content type and caption share the room; the four on the right are as narrow as their contents. */}
            <colgroup>
              <col className="w-9" />
              <col className="w-[24%]" />
              <col className="w-[15%]" />
              <col />
              <col className="w-16" />
              <col className="w-14" />
              <col className="w-[88px]" />
              <col className="w-[108px]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-card">
              <tr className="text-left text-xs text-text-muted">
                <th className="pb-2">
                  <input
                    ref={headerBox}
                    type="checkbox"
                    aria-label={shownTicked ? "Clear the ticks" : "Select the posts shown"}
                    checked={allTicked}
                    disabled={!pickable.length || busy}
                    onChange={toggleAll}
                    className="size-4 accent-[var(--accent)]"
                  />
                </th>
                <th className="pb-2 font-medium">Account</th>
                <th className="pb-2 font-medium">Content type</th>
                <th className="pb-2 font-medium">Caption</th>
                <th className="!px-1 pb-2">
                  <SortHeader label="Date" active={sort?.key === "date"} dir={sort?.dir ?? "desc"} onClick={() => sortBy("date")} />
                </th>
                <th className="!px-1 pb-2">
                  <SortHeader label="Views" active={sort?.key === "views"} dir={sort?.dir ?? "desc"} onClick={() => sortBy("views")} />
                </th>
                <th className="!px-1 pb-2">
                  <SortHeader label="Engagement" active={sort?.key === "engagement"} dir={sort?.dir ?? "desc"} onClick={() => sortBy("engagement")} />
                </th>
                <th className="!px-1 pb-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const isBought = bought(p);
                const on = picked.has(key(p));
                return (
                  <tr key={key(p)} className="border-t border-border align-top">
                    <td className="py-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${p.account} post`}
                        checked={on}
                        disabled={isBought || busy}
                        onChange={() => toggle(p)}
                        className="size-4 accent-[var(--accent)]"
                      />
                    </td>
                    <td className="py-3">
                      <div className="flex min-w-0 items-center gap-1.5 font-medium">
                        <PlatformIcon platform={p.platform} className="size-3.5 shrink-0" />
                        <PhoneBadge phone={p.phone} />
                        <span className="truncate" title={p.displayName && p.displayName !== accountLabel(p.account, p.displayName) ? p.displayName : p.account}>
                          {accountLabel(p.account, p.displayName)}
                        </span>
                        {p.postUrl && (
                          <a href={p.postUrl} target="_blank" rel="noreferrer" aria-label="Open post" className="shrink-0 text-text-muted hover:text-text-primary">
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="truncate py-3 text-text-muted">{contentTypeLabel(p.contentType)}</td>
                    <td className="py-3">
                      <p className="line-clamp-2 text-text-muted">{p.caption || "—"}</p>
                    </td>
                    <td className="!px-1 py-3 whitespace-nowrap text-text-muted tnum">
                      {formatEtDate(p.postedAt)}
                      {/* Handed out on the To-do, not posted yet: no link and no numbers until it goes out. */}
                      {p.upcoming && <div className="text-[11px] text-accent">Upcoming</div>}
                    </td>
                    <td className="!px-1 py-3 tnum">{compact(p.views)}</td>
                    <td className="!px-1 py-3 tnum">{compact(p.engagement)}</td>
                    <td className="!px-1 py-3 text-right whitespace-nowrap">
                      {isBought ? (
                        <StatusPill tone="ok">Bought</StatusPill>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setAsking([p])}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
                        >
                          <Sparkle className="size-3.5" />
                          {p.setId && p.setComments ? "Regenerate" : "Generate"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {asking && (
        <Modal
          title="How many comments?"
          subtitle={asking.length === 1 ? accountLabel(asking[0].account, asking[0].displayName) : `${asking.length} posts`}
          onClose={busy ? () => {} : () => setAsking(null)}
          footer={
            <div className="flex items-center justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setAsking(null)} className="rounded-full px-4 py-2 text-sm text-text-muted hover:text-text-primary">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => generate(asking, count)}
                className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-black transition-opacity disabled:opacity-40"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkle className="size-4" />}
                Generate
              </button>
            </div>
          }
        >
          <Stepper
            label={asking.length === 1 ? "Comments for this post" : "Comments for each post"}
            hint={
              asking.some((p) => p.platform === "facebook") && count < 10
                ? "Facebook orders need at least 10"
                : undefined
            }
            hintTone="danger"
            value={count}
            onChange={setCount}
            min={COMMENT_COUNT.min}
            max={COMMENT_COUNT.max}
          />
        </Modal>
      )}
    </DashCard>
  );
}
