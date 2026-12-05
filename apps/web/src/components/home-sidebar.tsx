"use client";

import Link from "next/link";
import { FiClock, FiCoffee, FiStar } from "react-icons/fi";
import { useDropCountdown } from "./landing/countdown";

export type ActiveDrop = { question: string; opensAt: string; closesAt: string } | null;
export type MessItem = {
  id: string;
  mealSlot: string;
  name: string;
  serveDate: string;
  avgRating: number | null;
  ratingCount: number;
};

const SLOT_ORDER = ["breakfast", "lunch", "snacks", "dinner"];

/** The compact right column on /home: tonight's 9 PM drop and the mess menu. */
export function HomeSidebar({
  campusSlug,
  drop,
  dropOpen,
  messItems,
  messDate,
  messIsToday,
}: {
  campusSlug: string;
  drop: ActiveDrop;
  /** Worked out on the server, so the card doesn't change after hydration. */
  dropOpen: boolean;
  messItems: MessItem[];
  messDate: string | null;
  messIsToday: boolean;
}) {
  const left = useDropCountdown();
  const items = [...messItems].sort(
    (a, b) => SLOT_ORDER.indexOf(a.mealSlot) - SLOT_ORDER.indexOf(b.mealSlot),
  );

  return (
    <aside className="space-y-4 lg:sticky lg:top-22 lg:self-start">
      <section className="rounded-xl border border-[#e7e7e5] bg-white p-4">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0d0d0d]">
          <FiClock className="size-4 text-[#E8262B]" /> 9 PM Drop
        </h3>
        {dropOpen && drop ? (
          <>
            <p className="mt-2 font-mono-label text-xs text-[#E8262B]">Live now</p>
            <p className="mt-1 text-sm leading-snug text-[#0d0d0d]">{drop.question}</p>
            <Link
              href={`/c/${campusSlug}/drop`}
              className="mt-3 inline-block text-xs font-medium text-[#E8262B] hover:underline"
            >
              Answer tonight&apos;s drop →
            </Link>
          </>
        ) : (
          <>
            <p className="mt-2 font-mono-label text-xs text-[#6f6f6f]">Next drop in</p>
            <p
              className="font-pixelify mt-0.5 text-3xl font-bold tabular-nums text-[#E8262B]"
              aria-hidden="true"
            >
              {left}
            </p>
            <p className="sr-only">The drop opens every day at 9 PM India time.</p>
            <p className="mt-1 text-xs leading-relaxed text-[#6f6f6f]">
              One question at 9 PM. The top answer wears the crown for 24 hours.
            </p>
            <Link
              href={`/c/${campusSlug}/drop`}
              className="mt-3 inline-block text-xs font-medium text-[#E8262B] hover:underline"
            >
              See the last drop →
            </Link>
          </>
        )}
      </section>

      <section className="rounded-xl border border-[#e7e7e5] bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0d0d0d]">
            <FiCoffee className="size-4 text-[#E8262B]" />
            {messIsToday ? "Today's Mess Menu" : "Mess Menu"}
          </h3>
          {messDate && !messIsToday && (
            <span className="font-mono-label text-xs text-[#6f6f6f]">{messDate}</span>
          )}
        </div>
        {items.length > 0 ? (
          <ul className="mt-3 divide-y divide-[#efefed]">
            {items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="font-mono-label text-xs text-[#6f6f6f] capitalize">
                    {item.mealSlot}
                  </p>
                  <p className="text-sm text-[#0d0d0d]">{item.name}</p>
                </div>
                {item.ratingCount > 0 && item.avgRating !== null ? (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#0d0d0d]"
                    title={`${item.ratingCount} ratings`}
                  >
                    <FiStar className="size-3.5 text-[#E8262B]" />
                    {item.avgRating.toFixed(1)}
                    <span className="text-[#6f6f6f]">({item.ratingCount})</span>
                  </span>
                ) : (
                  <span className="shrink-0 text-xs text-[#6f6f6f]">Not rated</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-[#6f6f6f]">No menu posted yet.</p>
        )}
        <Link
          href={`/c/${campusSlug}/m/mess`}
          className="mt-2 inline-block text-xs font-medium text-[#E8262B] hover:underline"
        >
          {messIsToday ? "Rate today's dishes →" : "Open mess ratings →"}
        </Link>
      </section>
    </aside>
  );
}
