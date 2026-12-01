import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { LineIcon } from "@/components/line-icons";
import { findBoard } from "@/lib/boards";
import type { FeedPost } from "@/lib/feed";
import { PostAction, ShareButton, Vote } from "./post-controls";
import { Empty, timeAgo } from "./ui";

/** One feed row. `full` is the thread page: whole body, title as the page heading. */
export function PostRow({ post, rank, full = false }: { post: FeedPost; rank?: number; full?: boolean }) {
  const board = findBoard(post.board);
  const href = `/p/${post.id}`;
  const Title = full ? "h1" : "h2";

  return (
    <article className="post">
      {rank !== undefined && <span className="rank" aria-label={`Rank ${rank}`}>{rank}</span>}
      <Vote postId={post.id} score={post.score} myVote={post.myVote} />
      <div className="post-body">
        <p className="mono post-kicker">
          <Link href={`/boards/${post.board}`}>{board?.name ?? post.board}</Link> / {timeAgo(post.createdAt)}
        </p>
        <Title className={`post-title ${full ? "post-title--full" : ""}`}>
          {full ? post.title : <Link href={href}>{post.title}</Link>}
        </Title>
        {post.body && <p className={`post-text ${full ? "" : "post-text--clamp"}`}>{post.body}</p>}
        <div className="post-foot">
          <span>
            by <b className="text-foreground">{post.author ?? "deleted"}</b>
          </span>
          <Link href={href} className="act" aria-label={`${post.replies} replies`}>
            <MessageCircle className="size-4" /> {post.replies}
          </Link>
          <ShareButton path={href} title={post.title} />
          <PostAction postId={post.id} mine={post.mine} />
        </div>
      </div>
      <span aria-hidden className="post-ico dots">
        <LineIcon name={board?.icon ?? "chat"} />
      </span>
    </article>
  );
}

export function PostList({
  posts,
  empty,
  ranked = false,
}: {
  posts: FeedPost[];
  empty: { title: string; hint: string };
  ranked?: boolean;
}) {
  if (posts.length === 0) return <Empty {...empty} />;
  return (
    <ol className="feed">
      {posts.map((post, index) => (
        <li key={post.id}>
          <PostRow post={post} rank={ranked ? index + 1 : undefined} />
        </li>
      ))}
    </ol>
  );
}
