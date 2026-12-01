import type { Metadata } from "next";
import { Suspense } from "react";
import { PostList } from "@/components/app/post-card";
import { Side } from "@/components/app/side";
import { Skeleton } from "@/components/app/ui";
import { getPosts } from "@/lib/feed";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "Top 10 Today | BBHub" };

export default function TopPage() {
  return (
    <div className="page">
      <div className="heading">
        <div>
          <p className="mono eyebrow">Ranked daily</p>
          <h1 className="mt-4">Top 10 today</h1>
        </div>
        <p>The posts campus cared about since midnight.</p>
      </div>
      <div className="cols">
        <Suspense fallback={<Skeleton />}>
          <TopList />
        </Suspense>
        <Side />
      </div>
    </div>
  );
}

async function TopList() {
  const me = await requireStudent();
  const posts = await getPosts(me, { filter: "today", sort: "top", limit: 10 });
  return (
    <PostList posts={posts} ranked empty={{ title: "Nothing ranked yet", hint: "Today’s first post takes the top spot." }} />
  );
}
