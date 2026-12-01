import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = {
  title: "Grievance Officer | BBHub",
  description: "Who to contact about content or account issues on BBHub.",
};

export default function GrievancePage() {
  return (
    <SiteShell>
      <main className="center grid-lines">
        <div className="sheet">
          <p className="mono eyebrow">Support</p>
          <h1 className="title">Grievance Officer</h1>
          <p className="text-sm leading-relaxed text-muted">
            BBHub’s grievance officer and their contact details will be listed here soon.
          </p>
          <Link href="/" className="btn btn-dark mt-6 w-full">
            Back to BBHub
          </Link>
        </div>
        <p className="text-balance text-center text-xs text-muted">
          Student-run. Not affiliated with any university administration.
        </p>
      </main>
    </SiteShell>
  );
}
