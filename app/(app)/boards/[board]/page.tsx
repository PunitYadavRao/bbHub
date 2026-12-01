import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PostList } from "@/components/app/post-card";
import { Side } from "@/components/app/side";
import { Skeleton } from "@/components/app/ui";
import { DropCountdown } from "@/components/countdown";
import { LineIcon } from "@/components/line-icons";
import { findBoard } from "@/lib/boards";
import { SORTS, getBoardStats, getPosts, toSort } from "@/lib/feed";
import { requireStudent } from "@/lib/session";

export async function generateMetadata({ params }: PageProps<"/boards/[board]">): Promise<Metadata> {
  const board = findBoard((await params).board);
  return { title: `${board?.name ?? "Board"} | BBHub` };
}

export default function BoardPage(props: PageProps<"/boards/[board]">) {
  return (
    <Suspense fallback={<Skeleton />}>
      <BoardView {...props} />
    </Suspense>
  );
}

async function BoardView({ params, searchParams }: PageProps<"/boards/[board]">) {
  const [me, { board: id }, query] = await Promise.all([requireStudent(), params, searchParams]);
  const board = findBoard(id);
  if (!board) notFound();

  const about = query.tab === "about";
  const sort = toSort(query.sort ?? "hot");
  const [stats, posts] = await Promise.all([
    getBoardStats(me),
    about ? [] : getPosts(me, { board: board.id, sort }),
  ]);
  const totals = stats.get(board.id);

  return (
    <div className="page">
      <header className="bhero">
        <span aria-hidden className="bhero-art">
          <LineIcon name={board.icon} />
        </span>
        <p className="mono eyebrow">
          <Link href="/boards">Boards</Link> / {me.collegeName}
        </p>
        <h1>{board.name}</h1>
        <p className="sub">{board.blurb}</p>
        <dl className="stats">
          <div>
            <dt>Posts</dt>
            <dd>{totals?.posts ?? 0}</dd>
          </div>
          <div>
            <dt>Replies</dt>
            <dd>{totals?.replies ?? 0}</dd>
          </div>
        </dl>
        {board.id === "drop" && (
          <div className="countdown-wrap">
            <DropCountdown />
          </div>
        )}
        <div className="btns">
          <Link href={`/new?board=${board.id}`} className="btn btn-white">
            <Plus className="size-4" /> Post to {board.name}
          </Link>
        </div>
      </header>

      <div className="cols">
        <section aria-label={about ? "About" : "Posts"}>
          <nav aria-label="Board sections" className="tabs mono">
            {SORTS.map((option) => (
              <Link key={option} href={`/boards/${board.id}?sort=${option}`} aria-current={!about && option === sort ? "page" : undefined}>
                {option}
              </Link>
            ))}
            <Link href={`/boards/${board.id}?tab=about`} aria-current={about ? "page" : undefined}>
              About
            </Link>
          </nav>
          {about ? (
            <ol className="facts">
              {[
                board.blurb,
                `Only verified ${me.collegeName} students can read or post here.`,
                "No real names. Replies get a fresh alias in every thread.",
                "Be decent: no names, roll numbers or phone numbers of other students.",
              ].map((line, index) => (
                <li key={line}>
                  <span className="mono">0{index + 1}</span>
                  {line}
                </li>
              ))}
            </ol>
          ) : (
            <PostList posts={posts} empty={{ title: "No posts here yet", hint: "Start this board off." }} />
          )}
        </section>
        <Side />
      </div>
    </div>
  );
}
