"use client";

import type { CampusSummary } from "@bbhub/contracts";
import { Button, CampusMonogram } from "@bbhub/ui";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FiAward, FiCompass, FiLogOut, FiSearch, FiShield, FiUserCheck } from "react-icons/fi";
import { apiFetch } from "@/lib/api";
import { useAuth } from "./auth-context";

export function WebShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { me, openJoinModal, logout } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CampusSummary[]>([]);
  const [openResults, setOpenResults] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ campuses: CampusSummary[] }>(
          `/campuses/search?q=${encodeURIComponent(trimmed)}&limit=6`,
        );
        setResults(res.campuses);
        setOpenResults(true);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const primaryCampus = me?.user?.memberships[0];

  // The landing page brings its own full-width header and footer.
  if (pathname === "/") return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-[#e7e7e5] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/home" className="flex shrink-0 items-center gap-2.5">
            <Image src="/icon-192.png" alt="BBHub" width={30} height={30} className="rounded-md" />
            <span className="font-pixelify text-lg font-bold tracking-tight text-[#0d0d0d]">
              <b className="text-[#E8262B]">B</b>ack
              <b className="text-[#E8262B]">B</b>encher
            </span>
          </Link>

          <div className="relative mx-2 flex-1 max-w-md">
            <FiSearch className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#6f6f6f]" />
            <input
              type="search"
              value={query}
              onFocus={() => results.length > 0 && setOpenResults(true)}
              onBlur={() => setTimeout(() => setOpenResults(false), 180)}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query.trim()) {
                  setOpenResults(false);
                  router.push(`/search?q=${encodeURIComponent(query.trim())}`);
                }
              }}
              placeholder="Search 32,000+ campuses..."
              className="w-full rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] py-1.5 pr-3 pl-9 text-sm text-[#0d0d0d] placeholder:text-[#6f6f6f] focus:border-[#E8262B] focus:bg-white focus:outline-none"
            />
            {openResults && results.length > 0 && (
              <div className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-[#e7e7e5] bg-white shadow-lg">
                {results.map((c) => (
                  <Link
                    key={c.id}
                    href={`/c/${c.slug}`}
                    className="flex items-center gap-3 px-3 py-2.5 text-sm hover:bg-[#f6f6f4]"
                  >
                    <CampusMonogram
                      campusId={c.id}
                      name={c.name}
                      shortName={c.shortName}
                      size={28}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[#0d0d0d]">{c.name}</p>
                      <p className="truncate text-xs text-[#6f6f6f]">
                        {[c.city, c.countryCode].filter(Boolean).join(", ")} ·{" "}
                        {c.status === "live"
                          ? "Live"
                          : `${c.memberCount}/${c.unlockThreshold} to unlock`}
                      </p>
                    </div>
                  </Link>
                ))}
                <Link
                  href={`/search?q=${encodeURIComponent(query.trim())}`}
                  className="block border-t border-[#e7e7e5] bg-[#f6f6f4] px-3 py-2 text-center text-xs font-medium text-[#E8262B]"
                >
                  View all results or add missing college
                </Link>
              </div>
            )}
          </div>

          <nav className="hidden items-center gap-4 text-sm text-[#6f6f6f] md:flex">
            <Link href="/in" className="inline-flex items-center gap-1 hover:text-[#0d0d0d]">
              <FiCompass className="size-4" /> India
            </Link>
            <Link href="/search" className="hover:text-[#0d0d0d]">
              Campuses
            </Link>
            <Link
              href="/c/rishihood-university/m/bench-wars"
              className="inline-flex items-center gap-1 hover:text-[#0d0d0d]"
            >
              <FiAward className="size-4 text-[#E8262B]" /> Bench Wars
            </Link>
            <Link href="/about" className="hover:text-[#0d0d0d]">
              About
            </Link>
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {me?.authenticated && me.user ? (
              <>
                {primaryCampus && (
                  <Link
                    href={`/c/${primaryCampus.campusSlug}`}
                    className="hidden items-center gap-1.5 rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] px-2.5 py-1.5 text-xs font-medium text-[#0d0d0d] hover:border-[#0d0d0d] sm:inline-flex"
                  >
                    <FiUserCheck className="size-3.5 text-emerald-700" />
                    {primaryCampus.campusName}
                  </Link>
                )}
                {me.user.handle ? (
                  <Link
                    href={`/u/${me.user.handle}`}
                    className="rounded-lg border border-[#e7e7e5] px-2.5 py-1.5 font-mono text-xs text-[#0d0d0d] hover:border-[#E8262B]"
                  >
                    @{me.user.handle}
                  </Link>
                ) : (
                  <span className="rounded-lg border border-[#e7e7e5] px-2.5 py-1.5 text-xs text-[#6f6f6f]">
                    Alias only
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => logout()}
                  title="Sign out"
                  className="rounded-lg p-2 text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
                >
                  <FiLogOut className="size-4" />
                </button>
              </>
            ) : (
              <Button size="sm" onClick={() => openJoinModal()}>
                Verify to post
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">{children}</main>

      <footer className="border-t border-[#e7e7e5] bg-white py-6 text-xs text-[#6f6f6f]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <FiShield className="size-4 text-[#E8262B]" />
            <span>
              BBHub Global · Student-run, read-free, anonymous by default. Not affiliated with any
              university administration.
            </span>
          </div>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {(
              [
                ["/search", "Directory"],
                ["/in", "India"],
                ["/about", "About"],
                ["/guidelines", "Guidelines"],
                ["/privacy", "Privacy"],
                ["/terms", "Terms"],
                ["/contact", "Contact"],
                ["/grievance", "Grievance & Data Rights"],
              ] as const
            ).map(([href, label]) => (
              <Link key={href} href={href} className="hover:text-[#0d0d0d]">
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
