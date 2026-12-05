import type { PostCardDto } from "@bbhub/contracts";
import { cookies } from "next/headers";
import Link from "next/link";
import { FiEye } from "react-icons/fi";
import { HomeFeed } from "@/components/home-feed";
import { type ActiveDrop, HomeSidebar, type MessItem } from "@/components/home-sidebar";
import { apiFetch } from "@/lib/api";
import {
  HOME_TAB_COOKIE,
  MEMBER_HINT_COOKIE,
  parseHomeTab,
  parseMemberHint,
} from "@/lib/member-hint";

export const dynamic = "force-dynamic";

/** BBHub is Rishihood-only for now: visitors see its bench first. */
const DEFAULT_CAMPUS = { campusSlug: "rishihood-university", campusName: "Rishihood University" };

type FeedPage = { posts: PostCardDto[]; nextCursor: string | null };

/** YYYY-MM-DD in India time (the campus time zone). */
function istDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

export default async function HomePage() {
  const jar = await cookies();
  const member = parseMemberHint(jar.get(MEMBER_HINT_COOKIE)?.value);
  const tab = parseHomeTab(jar.get(HOME_TAB_COOKIE)?.value);
  const campus = member ?? DEFAULT_CAMPUS;
  const slug = encodeURIComponent(campus.campusSlug);

  const [feed, dropRes, messRes] = await Promise.all([
    apiFetch<FeedPage>(
      tab === "campus"
        ? `/feed?scope=campus&campusSlug=${slug}&sort=hot`
        : "/feed?scope=global&sort=hot",
      { cache: "no-store" },
    ).catch((): FeedPage => ({ posts: [], nextCursor: null })),
    apiFetch<{ campusDrop: ActiveDrop }>(`/drops/active?campusSlug=${slug}`, {
      cache: "no-store",
    }).catch(() => ({ campusDrop: null })),
    apiFetch<{ items: MessItem[] }>(`/modules/${slug}/mess`, { nextRevalidate: 300 }).catch(() => ({
      items: [] as MessItem[],
    })),
  ]);

  const now = new Date();
  const drop = dropRes.campusDrop;
  const dropOpen = Boolean(drop && new Date(drop.opensAt) <= now && now < new Date(drop.closesAt));
  // The newest day on the menu; say which day it is if it isn't today.
  const messDay = messRes.items.reduce<string | null>(
    (latest, item) => (latest && latest > item.serveDate ? latest : item.serveDate),
    null,
  );
  const messItems = messRes.items.filter((item) => item.serveDate === messDay);
  const messIsToday = messDay === istDate(now);
  const messDate = messDay
    ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(
        new Date(`${messDay}T00:00:00Z`),
      )
    : null;

  return (
    <div className="space-y-5">
      {!member && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-[#e7e7e5] bg-white px-4 py-3">
          <p className="inline-flex items-center gap-2 text-sm text-[#555]">
            <FiEye className="size-4 shrink-0 text-[#E8262B]" />
            <span>
              <b className="font-semibold text-[#0d0d0d]">Read is free</b> · Sign in with your
              campus Google account to post
            </span>
          </p>
          <Link
            href="/join"
            className="shrink-0 rounded-lg bg-[#E8262B] px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white hover:bg-[#cf1f24]"
          >
            Sign in to post
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <HomeFeed
          member={member}
          campus={campus}
          initialTab={tab}
          initialPosts={feed.posts}
          initialCursor={feed.nextCursor}
        />
        <HomeSidebar
          campusSlug={campus.campusSlug}
          drop={drop}
          dropOpen={dropOpen}
          messItems={messItems}
          messDate={messDate}
          messIsToday={messIsToday}
        />
      </div>
    </div>
  );
}
