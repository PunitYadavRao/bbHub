import type { CampusDetail, PostCardDto } from "@bbhub/contracts";
import { notFound } from "next/navigation";
import { CampusHeader } from "@/components/campus-header";
import { FeedClient } from "@/components/feed-client";
import { PostComposer } from "@/components/post-composer";
import { apiFetch } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function CampusPage({ params }: { params: Promise<{ campus: string }> }) {
  const { campus: slug } = await params;

  let campusRes: { campus: CampusDetail };
  let feedRes: { posts: PostCardDto[]; nextCursor: string | null };

  try {
    [campusRes, feedRes] = await Promise.all([
      apiFetch<{ campus: CampusDetail }>(`/campuses/${encodeURIComponent(slug)}`, {
        nextRevalidate: 30,
      }),
      apiFetch<{ posts: PostCardDto[]; nextCursor: string | null }>(
        `/feed?scope=campus&campusSlug=${encodeURIComponent(slug)}&sort=hot`,
        { nextRevalidate: 15 },
      ),
    ]);
  } catch {
    notFound();
  }

  return (
    <div className="space-y-5">
      <CampusHeader campus={campusRes.campus} activeTab="feed" />
      <PostComposer
        campusId={campusRes.campus.id}
        campusName={campusRes.campus.shortName ?? campusRes.campus.name}
        campusSlug={campusRes.campus.slug}
      />
      <FeedClient
        initialPosts={feedRes.posts}
        initialCursor={feedRes.nextCursor}
        scope="campus"
        campusSlug={campusRes.campus.slug}
      />
    </div>
  );
}
