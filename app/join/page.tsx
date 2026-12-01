import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DOMAIN_NOTE } from "@/components/content";
import { SiteShell } from "@/components/site-shell";
import { googleEnabled } from "@/lib/auth";
import { CAMPUS_EMAIL_ERROR } from "@/lib/domain-guard";
import { getCurrentUser } from "@/lib/session";
import { JoinFlow } from "./join-flow";

export const metadata: Metadata = {
  title: "Log in to BBHub",
  description: "Sign in with your college Google account.",
};

export default function JoinPage({ searchParams }: PageProps<"/join">) {
  return (
    <SiteShell>
      <main className="center grid-lines">
        <div className="sheet">
          <p className="mono eyebrow">Campus accounts only</p>
          <h1 className="title">Take your seat on the bench.</h1>
          <p className="mb-6 text-sm text-muted">{DOMAIN_NOTE}</p>
          <Suspense fallback={<CardSkeleton />}>
            <JoinGate searchParams={searchParams} />
          </Suspense>
        </div>
        <p className="text-balance text-center text-xs text-muted">
          Student-run. Not affiliated with any university administration.
        </p>
      </main>
    </SiteShell>
  );
}

async function JoinGate({ searchParams }: Pick<PageProps<"/join">, "searchParams">) {
  const [me, params] = await Promise.all([getCurrentUser(), searchParams]);

  if (me?.onboardingCompleted || me?.isBanned) redirect("/home");

  return (
    <JoinFlow
      key={me?.id ?? "guest"}
      signedIn={Boolean(me)}
      googleEnabled={googleEnabled}
      initialError={describeError(params.error)}
    />
  );
}

// Errors Better Auth appends to the URL after a failed Google sign-in.
function describeError(code: string | string[] | undefined): string | null {
  if (typeof code !== "string") return null;
  if (code === "college_email_required") return CAMPUS_EMAIL_ERROR;
  return "Google sign-in didn't work. Use your college Google account and try again.";
}

function CardSkeleton() {
  return <div className="h-12 w-full animate-pulse rounded-md bg-surface-2" />;
}
