import type { Metadata } from "next";
import { SignOutButton } from "@/components/app/sign-out-button";
import { SiteShell } from "@/components/site-shell";

export const metadata: Metadata = { title: "Account suspended | BBHub" };

export default function SuspendedPage() {
  return (
    <SiteShell action={<SignOutButton />}>
      <main className="center grid-lines">
        <div className="sheet">
          <p className="mono eyebrow">Account</p>
          <h1 className="title">Account suspended</h1>
          <p className="text-sm text-muted">
            If you think this is a mistake, contact the BBHub team.
          </p>
        </div>
      </main>
    </SiteShell>
  );
}
