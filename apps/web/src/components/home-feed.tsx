"use client";

import type { PostCardDto } from "@bbhub/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type HomeTab,
  hintFromMe,
  type MemberHint,
  sameHint,
  writeHomeTab,
  writeMemberHint,
} from "@/lib/member-hint";
import { useAuth } from "./auth-context";
import { FeedClient } from "./feed-client";
import { PostComposer } from "./post-composer";

/**
 * The /home feed: a campus tab (the student's own campus, or Rishihood for visitors) and the
 * global bench. The server picks the layout and the first tab from cookies, so nothing jumps
 * on load; this only corrects course if the sign-in hint turns out to be stale.
 */
export function HomeFeed({
  member,
  campus,
  initialTab,
  initialPosts,
  initialCursor,
}: {
  /** Who the server thinks this is (from the hint cookie). */
  member: MemberHint | null;
  /** The campus tab's campus. */
  campus: { campusSlug: string; campusName: string };
  initialTab: HomeTab;
  /** First page of `initialTab`'s hot feed, rendered on the server. */
  initialPosts: PostCardDto[];
  initialCursor: string | null;
}) {
  const router = useRouter();
  const { me, loading } = useAuth();
  const [tab, setTab] = useState<HomeTab>(initialTab);
  const corrected = useRef(false);

  // The hint was missing or stale (just signed in, signed out elsewhere, session expired):
  // fix the cookie and re-render on the server once. Never loops, even if cookies are blocked.
  useEffect(() => {
    if (loading || corrected.current) return;
    const actual = hintFromMe(me);
    if (sameHint(actual, member)) return;
    corrected.current = true;
    writeMemberHint(actual);
    router.refresh();
  }, [loading, me, member, router]);

  function choose(next: HomeTab) {
    setTab(next);
    writeHomeTab(next);
  }

  const initial = (which: HomeTab) =>
    which === initialTab ? { initialPosts, initialCursor } : ({} as const);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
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
        {tab === "campus" && (
          <Link
            href={`/c/${campus.campusSlug}`}
            className="hidden shrink-0 text-xs font-medium text-[#E8262B] hover:underline sm:inline"
          >
            Campus page →
          </Link>
        )}
      </div>

      {tab === "campus" ? (
        <>
          {member && (
            <PostComposer
              campusId={member.campusId}
              campusName={member.campusName}
              campusSlug={member.campusSlug}
              showTags
            />
          )}
          <FeedClient
            key="campus"
            scope="campus"
            campusSlug={campus.campusSlug}
            {...initial("campus")}
          />
        </>
      ) : (
        <FeedClient key="global" scope="global" {...initial("global")} />
      )}
    </section>
  );
}
