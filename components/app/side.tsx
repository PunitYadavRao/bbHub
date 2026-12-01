import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { DropCountdown } from "@/components/countdown";
import { LineIcon } from "@/components/line-icons";
import { BOARDS } from "@/lib/boards";

export function DropCard() {
  return (
    <section className="side dots dropcard">
      <LineIcon name="crown" />
      <h2>Win tonight’s 9 PM drop</h2>
      <DropCountdown />
      <Link href="/boards/drop" className="btn btn-dark btn-sm">
        Go to the drop
      </Link>
    </section>
  );
}

/** The campus column next to every list page. */
export function Side() {
  return (
    <aside aria-label="Campus">
      <DropCard />
      <nav className="side" aria-label="All boards">
        <p className="mono">Boards</p>
        {BOARDS.map((board) => (
          <Link key={board.id} href={`/boards/${board.id}`}>
            <LineIcon name={board.icon} />
            {board.name}
            <ChevronRight className="chev size-4" aria-hidden />
          </Link>
        ))}
      </nav>
      <p className="fine">
        Student-run. Not affiliated with any university administration. Something wrong?{" "}
        <Link href="/grievance" className="underline">
          Contact the grievance officer
        </Link>
        .
      </p>
    </aside>
  );
}
