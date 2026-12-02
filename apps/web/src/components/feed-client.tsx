"use client";

import type { PostCardDto } from "@bbhub/contracts";
import { Button } from "@bbhub/ui";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { FiArrowUp } from "react-icons/fi";
import { apiFetch } from "@/lib/api";
import { useAuth } from "./auth-context";
import { PostCard } from "./post-card";

const SORTS = ["hot", "today", "latest", "top"] as const;

export function FeedClient({
  initialPosts,
  initialCursor,
  scope,
  campusSlug,
  country,
  city,
}: {
  initialPosts: PostCardDto[];
  initialCursor: string | null;
  scope: "global" | "country" | "city" | "campus";
  campusSlug?: string;
  country?: string;
  city?: string;
}) {
  const { me, refreshMe } = useAuth();
  const [sort, setSort] = useState<(typeof SORTS)[number]>("hot");
  const [newCount, setNewCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const query = useInfiniteQuery({
    queryKey: ["feed", scope, campusSlug ?? "", country ?? "", city ?? "", sort],
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ scope, sort });
      if (campusSlug) qs.set("campusSlug", campusSlug);
      if (country) qs.set("country", country);
      if (city) qs.set("city", city);
      if (pageParam) qs.set("cursor", pageParam);
      return apiFetch<{ posts: PostCardDto[]; nextCursor: string | null }>(
        `/feed?${qs.toString()}`,
      );
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    initialData:
      sort === "hot"
        ? {
            pages: [{ posts: initialPosts, nextCursor: initialCursor }],
            pageParams: [undefined],
          }
        : undefined,
  });

  const posts = query.data?.pages.flatMap((p) => p.posts) ?? [];

  // Refresh immediately when a post is created locally
  useEffect(() => {
    const onCreated = () => {
      void query.refetch();
    };
    window.addEventListener("bbhub:post-created", onCreated);
    return () => window.removeEventListener("bbhub:post-created", onCreated);
  }, [query]);

  // Overlay personalized votes when authenticated
  useEffect(() => {
    const ids = posts.map((p) => p.id);
    if (ids.length > 0 && me?.authenticated) {
      void refreshMe(ids);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.authenticated, posts.length]);

  // Poll head ID every 30s for "N new posts" pill
  useEffect(() => {
    const headId = posts[0]?.id;
    if (!headId) return;
    const timer = setInterval(async () => {
      try {
        const qs = new URLSearchParams({ scope, sort: "latest", limit: "5" });
        if (campusSlug) qs.set("campusSlug", campusSlug);
        if (country) qs.set("country", country);
        if (city) qs.set("city", city);
        const latest = await apiFetch<{ posts: PostCardDto[] }>(`/feed?${qs.toString()}`);
        const newerIdx = latest.posts.findIndex((p) => p.id === headId);
        if (newerIdx > 0) setNewCount(newerIdx);
      } catch {}
    }, 30_000);
    return () => clearInterval(timer);
  }, [campusSlug, city, country, posts, scope]);

  // Prefetch next page around 70% scroll
  useEffect(() => {
    const onScroll = () => {
      if (!query.hasNextPage || query.isFetchingNextPage) return;
      const doc = document.documentElement;
      const progress = (window.scrollY + window.innerHeight) / Math.max(doc.scrollHeight, 1);
      if (progress >= 0.7) {
        void query.fetchNextPage();
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [query]);

  const virtualizer = useWindowVirtualizer({
    count: posts.length,
    estimateSize: () => 180,
    overscan: 5,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-[#e7e7e5] pb-2">
        <div className="flex items-center gap-1">
          {SORTS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setNewCount(0);
                setSort(s);
              }}
              className={`rounded-lg px-3 py-1.5 font-mono-label text-xs transition-colors ${
                sort === s
                  ? "bg-[#0d0d0d] text-white"
                  : "text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {newCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setNewCount(0);
              void query.refetch();
            }}
            className="inline-flex items-center gap-1 rounded-full bg-[#E8262B] px-3 py-1 text-xs font-medium text-white"
          >
            <FiArrowUp className="size-3" /> {newCount} new posts
          </button>
        )}
      </div>

      {posts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d6d6d3] bg-white p-10 text-center">
          <p className="text-sm font-semibold text-[#0d0d0d]">The bench is quiet here.</p>
          <p className="mt-1 text-xs text-[#6f6f6f]">
            Be the first verified student to drop something on this campus.
          </p>
        </div>
      ) : (
        <div
          ref={listRef}
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            position: "relative",
          }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const post = posts[virtualRow.index]!;
            return (
              <div
                key={post.id}
                data-index={virtualRow.index}
                ref={virtualizer.measureElement}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
                }}
                className="pb-3"
              >
                <PostCard
                  post={post}
                  isFirst={virtualRow.index === 0}
                  initialVote={me?.votes[post.id] ?? 0}
                />
              </div>
            );
          })}
        </div>
      )}

      {query.hasNextPage && (
        <div className="pt-2 text-center">
          <Button
            variant="secondary"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? "Loading..." : "Load older posts"}
          </Button>
        </div>
      )}
    </div>
  );
}
