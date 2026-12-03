import type { CampusSummary, PostCardDto } from "@bbhub/contracts";
import { CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { FiArrowRight, FiAward, FiGlobe, FiLock, FiUnlock } from "react-icons/fi";
import { FeedClient } from "@/components/feed-client";
import { PinnedCampusBanner } from "@/components/pinned-campus-banner";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let feedData: { posts: PostCardDto[]; nextCursor: string | null } = {
    posts: [],
    nextCursor: null,
  };
  let campuses: CampusSummary[] = [];

  try {
    const [feedRes, campRes] = await Promise.all([
      apiFetch<{ posts: PostCardDto[]; nextCursor: string | null }>("/feed?scope=global&sort=hot", {
        nextRevalidate: 15,
      }),
      apiFetch<{ campuses: CampusSummary[] }>("/campuses/search?limit=8", {
        nextRevalidate: 60,
      }),
    ]);
    feedData = feedRes;
    campuses = campRes.campuses;
  } catch {
    // Graceful fallback when API is booting
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-[#e7e7e5] bg-white p-6 sm:p-8">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono-label inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-[11px] font-medium text-[#E8262B]">
            <FiGlobe className="size-3.5" /> Read free · Verify once · Anonymous by default
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#0d0d0d] sm:text-4xl">
            Every campus&apos;s <span className="text-[#E8262B]">back bench.</span>
          </h1>
          <p className="text-sm leading-relaxed text-[#555]">
            Browse global campus feeds, 9 PM Drops, mess ratings, and applicant Q&amp;A with zero
            login. Verify your college email only when you want to post, vote, or comment.
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              href="/search"
              className="inline-flex items-center gap-2 rounded-lg bg-[#E8262B] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#cf1f24]"
            >
              Find your campus <FiArrowRight className="size-4" />
            </Link>
            <Link
              href="/c/rishihood-university"
              className="inline-flex items-center gap-2 rounded-lg border border-[#d6d6d3] bg-white px-4 py-2.5 text-sm font-medium text-[#0d0d0d] hover:border-[#0d0d0d]"
            >
              Explore Rishihood
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-4">
          <PinnedCampusBanner />
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight text-[#0d0d0d]">Global Bench</h2>
            <Link href="/in" className="text-xs font-medium text-[#E8262B] hover:underline">
              Browse India campuses →
            </Link>
          </div>
          <FeedClient
            initialPosts={feedData.posts}
            initialCursor={feedData.nextCursor}
            scope="global"
          />
        </section>

        <aside className="space-y-4">
          <div className="rounded-xl border border-[#e7e7e5] bg-white p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0d0d0d]">Campuses</h3>
              <Link href="/search" className="text-xs text-[#E8262B] hover:underline">
                See all
              </Link>
            </div>
            <div className="mt-3 space-y-2.5">
              {campuses.map((c) => (
                <Link
                  key={c.id}
                  href={`/c/${c.slug}`}
                  className="flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-[#f6f6f4]"
                >
                  <CampusMonogram campusId={c.id} name={c.name} shortName={c.shortName} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#0d0d0d]">
                      {c.shortName ?? c.name}
                    </p>
                    <p className="truncate text-[11px] text-[#6f6f6f]">
                      {[c.city, c.countryCode].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  {c.status === "live" ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      <FiUnlock className="size-3" /> Live
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#f6f6f4] px-2 py-0.5 font-mono text-[10px] text-[#6f6f6f]">
                      <FiLock className="size-3" /> {c.memberCount}/{c.unlockThreshold}
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#e7e7e5] bg-white p-4">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0d0d0d]">
              <FiAward className="size-4 text-[#E8262B]" /> Bench Wars
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#6f6f6f]">
              Campuses compete weekly on active bench posts and funniest 9 PM Drop answers.
            </p>
            <Link
              href="/c/rishihood-university/m/bench-wars"
              className="mt-3 inline-block text-xs font-medium text-[#E8262B] hover:underline"
            >
              View live campus rankings →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
