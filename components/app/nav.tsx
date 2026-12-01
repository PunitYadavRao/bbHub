"use client";

import { Flame, House, LayoutGrid, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/home", label: "Feed" },
  { href: "/boards", label: "Boards" },
  { href: "/boards/drop", label: "9 PM drop" },
  { href: "/top", label: "Top 10" },
];

const TABS = [
  { href: "/home", label: "Feed", Icon: House },
  { href: "/boards", label: "Boards", Icon: LayoutGrid },
  { href: "/new", label: "New post", Icon: Plus, plus: true },
  { href: "/top", label: "Top 10", Icon: Flame },
  { href: "/me", label: "Profile", Icon: UserRound },
];

function isActive(path: string, href: string) {
  if (href === "/boards") return path === "/boards" || (path.startsWith("/boards/") && path !== "/boards/drop");
  return path === href;
}

/** Top bar links (laptops, tablets). Without a path, nothing is marked active. */
export function TopNav({ path = "" }: { path?: string }) {
  return (
    <nav aria-label="Main">
      {LINKS.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={isActive(path, href) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Bottom bar (phones). */
export function TabBar({ path = "" }: { path?: string }) {
  return (
    <nav aria-label="Tabs" className="tabbar">
      {TABS.map(({ href, label, Icon, plus }) => (
        <Link
          key={href}
          href={href}
          aria-label={plus ? label : undefined}
          aria-current={isActive(path, href) ? "page" : undefined}
          className={plus ? "plus" : "mono"}
        >
          <Icon className={plus ? "size-6" : "size-5"} aria-hidden />
          {!plus && label}
        </Link>
      ))}
    </nav>
  );
}

export const ActiveTopNav = () => <TopNav path={usePathname()} />;
export const ActiveTabBar = () => <TabBar path={usePathname()} />;
