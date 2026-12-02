import type { PostCardDto } from "@bbhub/contracts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FiAward, FiCheckCircle } from "react-icons/fi";
import { PostCard } from "@/components/post-card";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function HandleProfilePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  let data: {
    profile: {
      handle: string;
      karma: number;
      isOfficial: boolean;
      isMod: boolean;
      campuses: Array<{
        campusName: string;
        campusSlug: string;
        method: string;
        kind: string;
      }>;
      joinedAt: string;
    };
    posts: PostCardDto[];
  };

  try {
    data = await apiFetch(`/me/profile/${encodeURIComponent(handle)}`, {
      nextRevalidate: 30,
    });
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#e7e7e5] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-mono text-2xl font-bold text-[#0d0d0d]">@{data.profile.handle}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.profile.campuses.map((c) => (
                <Link
                  key={c.campusSlug}
                  href={`/c/${c.campusSlug}`}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
                >
                  <FiCheckCircle className="size-3.5" /> Verified · {c.campusName}
                </Link>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-[#f6f6f4] px-4 py-2.5 text-right">
            <p className="font-mono-label text-[10px] text-[#6f6f6f]">Karma</p>
            <p className="inline-flex items-center gap-1 font-mono text-xl font-bold text-[#0d0d0d]">
              <FiAward className="size-4 text-[#E8262B]" /> {data.profile.karma}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs text-[#6f6f6f]">
          Only posts published with this public handle appear here. Anonymous thread-alias posts are
          never linked to profiles.
        </p>
      </div>

      <div className="space-y-3">
        {data.posts.length === 0 ? (
          <p className="text-sm text-[#6f6f6f]">No public handle posts yet.</p>
        ) : (
          data.posts.map((p, idx) => <PostCard key={p.id} post={p} isFirst={idx === 0} />)
        )}
      </div>
    </div>
  );
}
