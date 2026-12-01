import type { CampusDetail, PostCardDto } from "@bbhub/contracts";
import { notFound } from "next/navigation";
import { FiAward } from "react-icons/fi";
import { CampusHeader } from "@/components/campus-header";
import { PostCard } from "@/components/post-card";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function Top10Page({
  params,
}: {
  params: Promise<{ campus: string; date: string }>;
}) {
  const { campus: slug, date } = await params;

  let campusRes: { campus: CampusDetail };
  let topRes: { posts: PostCardDto[]; archived: boolean };

  try {
    [campusRes, topRes] = await Promise.all([
      apiFetch<{ campus: CampusDetail }>(`/campuses/${encodeURIComponent(slug)}`, {
        nextRevalidate: 30,
      }),
      apiFetch<{ posts: PostCardDto[]; archived: boolean }>(
        `/campuses/${encodeURIComponent(slug)}/top/${encodeURIComponent(date)}`,
        { nextRevalidate: 30 },
      ),
    ]);
  } catch {
    notFound();
  }

  return (
    <div className="space-y-5">
      <CampusHeader campus={campusRes.campus} activeTab="top-10" />
      <div className="flex items-center justify-between rounded-xl border border-[#e7e7e5] bg-white px-4 py-3">
        <h2 className="inline-flex items-center gap-2 text-base font-bold text-[#0d0d0d]">
          <FiAward className="size-4 text-[#E8262B]" /> Top 10 · {date}
        </h2>
        <span className="font-mono text-xs text-[#6f6f6f]">
          {topRes.archived ? "Archived Snapshot" : "Live Ranking"}
        </span>
      </div>

      <div className="space-y-3">
        {topRes.posts.map((p, idx) => (
          <div key={p.id} className="flex items-start gap-3">
            <span className="mt-4 flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#0d0d0d] font-mono text-xs font-bold text-white">
              {idx + 1}
            </span>
            <div className="min-w-0 flex-1">
              <PostCard post={p} isFirst={idx === 0} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
