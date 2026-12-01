import type { CampusSummary, PostCardDto } from "@bbhub/contracts";
import { CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { FiMapPin } from "react-icons/fi";
import { FeedClient } from "@/components/feed-client";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function GeoFeedPage({
  params,
}: {
  params: Promise<{ country: string; city?: string[] }>;
}) {
  const { country, city } = await params;
  const countryCode = country.toUpperCase();
  const cityName = city?.[0] ? decodeURIComponent(city[0]) : undefined;

  const qs = new URLSearchParams({
    scope: cityName ? "city" : "country",
    country: countryCode,
    sort: "hot",
  });
  if (cityName) qs.set("city", cityName);

  let feedRes: { posts: PostCardDto[]; nextCursor: string | null } = {
    posts: [],
    nextCursor: null,
  };
  let campuses: CampusSummary[] = [];

  try {
    const [f, c] = await Promise.all([
      apiFetch<{ posts: PostCardDto[]; nextCursor: string | null }>(`/feed?${qs.toString()}`, {
        nextRevalidate: 15,
      }),
      apiFetch<{ campuses: CampusSummary[] }>(
        `/campuses/search?country=${encodeURIComponent(countryCode)}&limit=12`,
        { nextRevalidate: 60 },
      ),
    ]);
    feedRes = f;
    campuses = cityName
      ? c.campuses.filter((x) => x.city?.toLowerCase() === cityName.toLowerCase())
      : c.campuses;
  } catch {
    // Graceful empty fallback
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#e7e7e5] bg-white p-6">
        <p className="font-mono-label inline-flex items-center gap-1.5 text-[11px] text-[#E8262B]">
          <FiMapPin className="size-3.5" /> Regional Feed
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0d0d0d]">
          {cityName ? `${cityName}, ${countryCode}` : `${countryCode} Campuses`}
        </h1>
        <div className="mt-4 flex flex-wrap gap-2">
          {campuses.map((c) => (
            <Link
              key={c.id}
              href={`/c/${c.slug}`}
              className="inline-flex items-center gap-2 rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] px-3 py-1.5 text-xs font-medium text-[#0d0d0d] hover:border-[#E8262B]"
            >
              <CampusMonogram campusId={c.id} name={c.name} shortName={c.shortName} size={20} />
              {c.shortName ?? c.name}
            </Link>
          ))}
        </div>
      </div>

      <FeedClient
        initialPosts={feedRes.posts}
        initialCursor={feedRes.nextCursor}
        scope={cityName ? "city" : "country"}
        country={countryCode}
        city={cityName}
      />
    </div>
  );
}
