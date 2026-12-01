import Link from "next/link";
import { Suspense } from "react";
import { ActiveTabBar, ActiveTopNav, TabBar, TopNav } from "@/components/app/nav";
import { Avatar } from "@/components/app/ui";
import { SiteShell } from "@/components/site-shell";
import { getCurrentUser } from "@/lib/session";

// The shell prerenders; only the profile chip reads the session. Every page gates itself with requireStudent().
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SiteShell
      className="app"
      nav={
        <Suspense fallback={<TopNav />}>
          <ActiveTopNav />
        </Suspense>
      }
      action={
        <>
          <Link href="/new" className="btn btn-dark btn-sm">
            New post
          </Link>
          <Suspense fallback={null}>
            <UserChip />
          </Suspense>
        </>
      }
    >
      <main className="app-main">{children}</main>
      <Suspense fallback={<TabBar />}>
        <ActiveTabBar />
      </Suspense>
      <footer>
        <p>We’ve got your back , you’ve got the bench.</p>
        <div>
          <Link href="/home">Feed</Link>
          <Link href="/boards">Boards</Link>
          <Link href="/grievance">Grievance</Link>
        </div>
      </footer>
    </SiteShell>
  );
}

async function UserChip() {
  const me = await getCurrentUser();
  if (!me?.username) return null;
  return (
    <Link href="/me" className="user" aria-label={`Your profile, ${me.username}`}>
      <Avatar url={me.avatarUrl} name={me.username} size={28} />
      <span>{me.username}</span>
    </Link>
  );
}
