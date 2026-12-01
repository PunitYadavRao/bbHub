"use client";

import Link from "next/link";
import { FiBookmark } from "react-icons/fi";
import { useAuth } from "./auth-context";

export function PinnedCampusBanner() {
  const { me } = useAuth();
  const primary = me?.user?.memberships[0];
  if (!primary) return null;

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#e7e7e5] bg-white px-4 py-3">
      <div className="flex items-center gap-2 text-xs">
        <FiBookmark className="size-4 text-[#E8262B]" />
        <span className="text-[#6f6f6f]">Your pinned campus:</span>
        <strong className="text-[#0d0d0d]">{primary.campusName}</strong>
      </div>
      <Link
        href={`/c/${primary.campusSlug}`}
        className="text-xs font-semibold text-[#E8262B] hover:underline"
      >
        Open campus bench →
      </Link>
    </div>
  );
}
