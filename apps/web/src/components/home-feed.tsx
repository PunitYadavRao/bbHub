"use client";

import type { PostCardDto } from "@bbhub/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "./auth-context";
import { FeedClient, FeedSkeleton } from "./feed-client";
import { PostComposer } from "./post-composer";

type Tab = "campus" | "global";
const TAB_KEY = "bbhub_home_tab";

/**
 * The /home feed. Visitors get the global bench. Verified students also get their own
 * campus feed (with a composer), which is the default and remembered per browser.
 */
export function HomeFeed({
  initialPosts,
  initialCursor,
}: {
  initialPosts: PostCardDto[];
  initialCursor: string | null;
}) {
  const { me, loading } = useAuth();
  // undefined until localStorage has been read (after hydration).
  const [saved, setSaved] = useState<Tab | null | undefined>(undefined);

  useEffect(() => {
    try {
      const value = localStorage.getItem(TAB_KEY);
      setSaved(value === "campus" || value === "global" ? value : null);
    } catch {
      setSaved(null);
    }
  }, []);

  const memberships = me?.user?.memberships ?? [];
  const campus = memberships.find((m) => m.isPrimary) ?? memberships[0];
  const tab: Tab = campus ? (saved ?? "campus") : "global";

  // Members land on their campus by default; remember that so the next visit doesn't
  // flash the global feed first while sign-in is still being checked.
  const hasCampus = Boolean(campus);
  useEffect(() => {
    if (!hasCampus || saved !== null) return;
    setSaved("campus");
    try {
      localStorage.setItem(TAB_KEY, "campus");
    } catch {}
  }, [hasCampus, saved]);

  function choose(next: Tab) {
    setSaved(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {}
  }

  // Their last pick was their campus, but we don't know who they are yet: hold, don't flash.
  const waiting = loading && saved === "campus";

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        {campus ? (
          <div role="tablist" aria-label="Feed" className="flex min-w-0 items-center gap-4">
            {(
              [
                ["campus", campus.campusName],
                ["global", "Global Bench"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => choose(value)}
                className={`min-w-0 truncate text-lg font-bold tracking-tight transition-colors ${
                  tab === value ? "text-[#0d0d0d]" : "text-[#b4b4b0] hover:text-[#6f6f6f]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <h2 className="text-lg font-bold tracking-tight text-[#0d0d0d]">Global Bench</h2>
        )}
        {campus && tab === "campus" ? (
          <Link
            href={`/c/${campus.campusSlug}`}
            className="hidden shrink-0 text-xs font-medium text-[#E8262B] hover:underline sm:inline"
          >
            Campus page →
          </Link>
        ) : (
          <Link
            href="/in"
            className={`${campus ? "hidden sm:inline" : ""} shrink-0 text-xs font-medium text-[#E8262B] hover:underline`}
          >
            Browse India campuses →
          </Link>
        )}
      </div>

      {waiting ? (
        <FeedSkeleton />
      ) : campus && tab === "campus" ? (
        <>
          <PostComposer
            campusId={campus.campusId}
            campusName={campus.campusName}
            campusSlug={campus.campusSlug}
          />
          <FeedClient key="campus" scope="campus" campusSlug={campus.campusSlug} />
        </>
      ) : (
        <FeedClient
          key="global"
          initialPosts={initialPosts}
          initialCursor={initialCursor}
          scope="global"
        />
      )}
    </section>
  );
}
