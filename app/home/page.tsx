import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SiteShell } from "@/components/site-shell";
import { getCurrentUser } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = { title: "BBHub" };

export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const me = await getCurrentUser();
  if (!me) redirect("/join");

  if (me.isBanned) {
    return (
      <SiteShell>
        <main className="center grid-lines">
          <p className="sheet text-sm text-muted">
            This account has been suspended. If you think this is a mistake, contact the BBHub team.
          </p>
        </main>
      </SiteShell>
    );
  }

  if (!me.onboardingCompleted || !me.username) redirect("/join");

  return (
    <SiteShell
      action={
        <>
          <div className="flex items-center gap-2 rounded-full border border-border-strong py-1 pl-1.5 pr-3">
            {me.avatarUrl ? (
              <Image
                src={me.avatarUrl}
                alt={me.avatarLabel ?? "Avatar"}
                width={24}
                height={24}
                unoptimized
                className="size-6 rounded-full"
              />
            ) : (
              <div className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-[10px] font-bold">
                {me.username.slice(0, 2).toUpperCase()}
              </div>
            )}
            <span className="max-w-24 truncate text-xs font-medium sm:max-w-none">{me.username}</span>
          </div>
          <SignOutButton />
        </>
      }
    >
      <main className="center grid-lines">
        <div className="sheet">
          <p className="mono eyebrow">Verified</p>
          <h1 className="title">
            Welcome to BBHub, <span className="text-muted">{me.username}</span>
          </h1>
          <p className="text-sm text-muted">
            You&apos;re verified through your college Google account. Your email stays private and is never linked to
            anything you post.
          </p>
          <p className="mt-4 text-sm text-muted">The campus feed is coming next.</p>
        </div>
      </main>
    </SiteShell>
  );
}

function HomeSkeleton() {
  return (
    <SiteShell>
      <main className="center grid-lines">
        <div className="sheet h-56 animate-pulse" />
      </main>
    </SiteShell>
  );
}
