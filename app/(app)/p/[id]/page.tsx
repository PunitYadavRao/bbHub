import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReplyForm } from "@/components/app/forms";
import { PostRow } from "@/components/app/post-card";
import { Side } from "@/components/app/side";
import { Avatar, Skeleton, timeAgo } from "@/components/app/ui";
import { getPosts, getReplies } from "@/lib/feed";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "Thread | BBHub" };

export default function PostPage({ params }: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Thread params={params} />
    </Suspense>
  );
}

async function Thread({ params }: Pick<PageProps<"/p/[id]">, "params">) {
  const [me, { id }] = await Promise.all([requireStudent(), params]);
  const [[post], replies] = await Promise.all([getPosts(me, { id }), getReplies(me, id)]);
  if (!post) notFound();

  return (
    <div className="page">
      <title>{`${post.title} | BBHub`}</title>
      <Link href="/home" className="act mb-4 -ml-2">
        <ChevronLeft className="size-4" /> Back to the feed
      </Link>
      <div className="cols">
        <section aria-label="Thread">
          <div className="feed">
            <PostRow post={post} full />
          </div>
          <ReplyForm postId={post.id} isAuthor={post.mine} />
          <h2 className="mono eyebrow mb-2">
            {replies.length} {replies.length === 1 ? "reply" : "replies"}
          </h2>
          <ol className="feed">
            {replies.map((reply, index) => (
              <li key={reply.id} className="reply">
                <Avatar url={reply.isAuthor ? post.avatarUrl : null} name={reply.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{reply.name}</b>
                    {reply.isAuthor && <span className="mono op">OP</span>}
                    {reply.mine && <span className="mono">you</span>}
                    <span className="mono ml-auto">
                      #{index + 1} / {timeAgo(reply.createdAt)}
                    </span>
                  </p>
                  <p className="post-text">{reply.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <Side />
      </div>
    </div>
  );
}
