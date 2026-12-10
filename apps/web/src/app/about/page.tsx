import type { Metadata } from "next";
import Link from "next/link";
import { FiEyeOff, FiGlobe, FiLock, FiUnlock } from "react-icons/fi";

export const metadata: Metadata = {
  title: "About BBHub | Every campus's back bench",
  description:
    "BBHub gives all 32,000+ campuses a page. Read free, verify with your college email to post, and stay anonymous by default.",
  alternates: { canonical: "/about" },
};

const pillars = [
  {
    icon: FiGlobe,
    title: "Read is free",
    body: "Every feed, campus page and leaderboard is public. No login to look around.",
  },
  {
    icon: FiLock,
    title: "Write is verified",
    body: "A 6-digit code to your college email proves you belong. Only then can you post, vote or comment.",
  },
  {
    icon: FiEyeOff,
    title: "Anonymous by default",
    body: "A fresh alias in every thread. Your email is kept encrypted and never shown publicly.",
  },
  {
    icon: FiUnlock,
    title: "Campuses unlock with people",
    body: "Every campus exists from day one and goes live when enough verified students join.",
  },
];

export default function AboutPage() {
  return (
    <div className="-mx-4 -my-6 sm:-mx-6">
      <section className="bg-[#0d0d0d] px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <p className="font-mono-label text-[11px] text-[#E8262B]">About</p>
          <h1 className="mt-4 max-w-2xl text-4xl font-semibold tracking-tight text-white md:text-5xl">
            Every campus gets a back bench.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#a3a3a3]">
            BBHub is a student-run network of 32,000+ campus pages where the real conversation
            happens: the 9 PM Drop, Top 10 Today, mess ratings, Bench Wars, and honest Q&amp;A for
            applicants.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/search"
              className="rounded-lg bg-[#E8262B] px-4 py-2 text-sm font-medium text-white hover:bg-[#cf1f24]"
            >
              Find your campus
            </Link>
            <Link
              href="/guidelines"
              className="rounded-lg border border-white/20 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
            >
              Community guidelines
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2">
          {pillars.map(({ icon: Icon, title, body }) => (
            <div key={title} className="rounded-2xl border border-[#e7e7e5] bg-white p-6">
              <Icon className="size-5 text-[#E8262B]" />
              <h2 className="mt-3 text-lg font-semibold text-[#0d0d0d]">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#555]">{body}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-xs text-[#6f6f6f]">
          BBHub is independent and not affiliated with any university administration. See our{" "}
          <Link href="/terms" className="underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
