import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/app/ui";
import { LineIcon } from "@/components/line-icons";
import { BOARDS } from "@/lib/boards";
import { getBoardStats } from "@/lib/feed";
import { requireStudent } from "@/lib/session";

export const metadata: Metadata = { title: "Boards | BBHub" };

export default function BoardsPage() {
  return (
    <div className="page">
      <div className="heading">
        <div>
          <p className="mono eyebrow">Corners of the bench</p>
          <h1 className="mt-4">Boards</h1>
        </div>
        <p>Pick a corner. Every board is only for verified students of your campus.</p>
      </div>
      <Suspense fallback={<Skeleton />}>
        <BoardList />
      </Suspense>
    </div>
  );
}

async function BoardList() {
  const me = await requireStudent();
  const stats = await getBoardStats(me);

  return (
    <div className="grid">
      {BOARDS.map((board, index) => {
        const total = stats.get(board.id);
        return (
          <Link key={board.id} href={`/boards/${board.id}`} className="card">
            <div className="thumb dots">
              <span className="mono badge">{total?.posts ?? 0} posts</span>
              <LineIcon name={board.icon} />
              <span className="num">0{index + 1}</span>
            </div>
            <div className="body">
              <h2 className="text-[1.3rem] font-medium tracking-[-0.035em]">{board.name}</h2>
              <p>{board.blurb}</p>
              <ul className="meta mono">
                <li>{total?.replies ?? 0} replies</li>
              </ul>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
