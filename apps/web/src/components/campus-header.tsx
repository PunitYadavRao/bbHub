"use client";

import type { CampusDetail } from "@bbhub/contracts";
import { Button, CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { FiCheckCircle, FiLock, FiShare2 } from "react-icons/fi";
import { useAuth } from "./auth-context";

const MODULE_LINKS: Array<{
  key: string;
  label: string;
  href: (slug: string) => string;
}> = [
  { key: "feed", label: "Feed", href: (s) => `/c/${s}` },
  { key: "drop", label: "9 PM Drop", href: (s) => `/c/${s}/drop` },
  {
    key: "top-10",
    label: "Top 10",
    href: (s) => `/c/${s}/top/${new Date().toISOString().slice(0, 10)}`,
  },
  { key: "mess", label: "Mess", href: (s) => `/c/${s}/m/mess` },
  { key: "wordle", label: "Wordle", href: (s) => `/c/${s}/m/wordle` },
  {
    key: "hostel-league",
    label: "Hostel League",
    href: (s) => `/c/${s}/m/hostel-league`,
  },
  { key: "issues", label: "Issues", href: (s) => `/c/${s}/m/issues` },
  { key: "qna", label: "Q&A", href: (s) => `/c/${s}/m/qna` },
  {
    key: "bench-wars",
    label: "Bench Wars",
    href: (s) => `/c/${s}/m/bench-wars`,
  },
];

export function CampusHeader({
  campus,
  activeTab = "feed",
}: {
  campus: CampusDetail;
  activeTab?: string;
}) {
  const { me, openJoinModal } = useAuth();
  const isMember = Boolean(me?.user?.memberships.some((m) => m.campusId === campus.id));
  const pct = Math.min(100, Math.round((campus.memberCount / campus.unlockThreshold) * 100));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#e7e7e5] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <CampusMonogram
              campusId={campus.id}
              name={campus.name}
              shortName={campus.shortName}
              size={52}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-[#0d0d0d] sm:text-2xl">
                  {campus.name}
                </h1>
                {campus.status === "live" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    <FiCheckCircle className="size-3.5" /> Live · {campus.memberCount} verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                    <FiLock className="size-3.5" /> Seeded ({campus.memberCount} of{" "}
                    {campus.unlockThreshold})
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#6f6f6f]">
                {[campus.city, campus.region, campus.countryCode].filter(Boolean).join(", ")} ·{" "}
                <span className="font-mono">{campus.tz}</span>
                {campus.domains.length > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <span className="font-mono">
                      @{campus.domains.map((d) => d.domain).join(", @")}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/c/${campus.slug}`);
              }}
            >
              <FiShare2 className="size-3.5" /> Share link
            </Button>
            {!isMember && (
              <Button
                size="sm"
                onClick={() =>
                  openJoinModal({
                    campusId: campus.id,
                    campusName: campus.shortName ?? campus.name,
                    campusSlug: campus.slug,
                  })
                }
              >
                Verify student email
              </Button>
            )}
          </div>
        </div>

        {campus.status === "seeded" && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-amber-900">
              <span>
                {campus.memberCount} of {campus.unlockThreshold} verified students needed to unlock{" "}
                {campus.shortName ?? campus.name}
              </span>
              <span className="font-mono">{pct}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-amber-200/70">
              <div
                style={{ width: `${pct}%` }}
                className="h-full rounded-full bg-[#E8262B] transition-all"
              />
            </div>
          </div>
        )}
      </div>

      <nav
        aria-label="Campus modules"
        className="flex gap-1.5 overflow-x-auto rounded-xl border border-[#e7e7e5] bg-white p-1.5"
      >
        {MODULE_LINKS.map((item) => {
          const isEnabled =
            item.key === "feed" ||
            campus.modules.find((m) => m.key === item.key)?.enabled !== false;
          if (!isEnabled) return null;
          const active = activeTab === item.key;
          return (
            <Link
              key={item.key}
              href={item.href(campus.slug)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-[#E8262B] text-white"
                  : "text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
