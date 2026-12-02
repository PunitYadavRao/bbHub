"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

export type LegalSection = { id: string; title: string };

export function LegalDoc({
  eyebrow,
  title,
  updated,
  badge,
  sections,
  children,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  badge?: string;
  sections: LegalSection[];
  children: ReactNode;
}) {
  const [active, setActive] = useState(sections[0]?.id ?? "");

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting);
        if (hit.length) {
          setActive(
            hit.reduce((a, b) => (a.boundingClientRect.top < b.boundingClientRect.top ? a : b))
              .target.id,
          );
        }
      },
      { rootMargin: "-10% 0% -75% 0%" },
    );
    for (const s of sections) {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [sections]);

  return (
    <div className="-mx-4 -my-6 sm:-mx-6">
      <div className="bg-[#0d0d0d] px-4 pt-14 pb-12 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <p className="font-mono-label text-[11px] text-[#8a8a8a]">
            <Link href="/" className="hover:text-white">
              Home
            </Link>{" "}
            <span className="opacity-40">/</span> <span className="text-[#E8262B]">{eyebrow}</span>
          </p>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white md:text-5xl">
            {title}
          </h1>
          <p className="mt-3 text-[13px] text-[#8a8a8a]">Last updated {updated}</p>
          {badge && (
            <span className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#E8262B]/50 bg-[#E8262B]/10 px-3 py-1.5 text-xs text-[#ff7f82]">
              <span className="size-1.5 rounded-full bg-[#E8262B]" />
              {badge}
            </span>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex items-start gap-14">
          <aside className="sticky top-24 hidden w-56 flex-none lg:block">
            <p className="font-mono-label mb-4 border-b border-[#e7e7e5] pb-3 text-[10px] text-[#6f6f6f]">
              Contents
            </p>
            <nav className="border-l border-[#e7e7e5]">
              {sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className={`-ml-px block border-l-2 py-1 pl-3.5 text-xs leading-relaxed transition-colors ${
                    active === s.id
                      ? "border-[#E8262B] font-semibold text-[#E8262B]"
                      : "border-transparent text-[#6f6f6f] hover:text-[#0d0d0d]"
                  }`}
                >
                  {s.title}
                </a>
              ))}
            </nav>
          </aside>
          <article className="legal-prose min-w-0 max-w-3xl flex-1">{children}</article>
        </div>
      </div>
    </div>
  );
}

export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="legal-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Table({ rows }: { rows: [string, string][] }) {
  return (
    <div className="legal-table">
      {rows.map(([k, v]) => (
        <div key={k} className="legal-row">
          <span>{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}
