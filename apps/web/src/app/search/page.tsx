"use client";

import type { CampusSummary } from "@bbhub/contracts";
import { Button, CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { FiPlusCircle, FiSearch } from "react-icons/fi";
import { apiFetch } from "@/lib/api";

function SearchInner() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get("q") ?? "";
  const [q, setQ] = useState(initialQ);
  const [campuses, setCampuses] = useState<CampusSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // "Can't find your college?" form
  const [showSuggest, setShowSuggest] = useState(false);
  const [sugName, setSugName] = useState("");
  const [sugCity, setSugCity] = useState("");
  const [sugCountry, setSugCountry] = useState("IN");
  const [sugWebsite, setSugWebsite] = useState("");
  const [sugDomain, setSugDomain] = useState("");
  const [sugMessage, setSugMessage] = useState<string | null>(null);
  const [sugError, setSugError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ campuses: CampusSummary[] }>(
      `/campuses/search?q=${encodeURIComponent(q.trim())}&limit=40`,
    )
      .then((res) => {
        if (!cancelled) setCampuses(res.campuses);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q]);

  async function handleSuggest(e: React.FormEvent) {
    e.preventDefault();
    setSugError(null);
    setSugMessage(null);
    try {
      const res = await apiFetch<{ message: string }>("/campuses/suggest", {
        method: "POST",
        body: JSON.stringify({
          name: sugName,
          city: sugCity,
          countryCode: sugCountry,
          website: sugWebsite,
          emailDomain: sugDomain,
        }),
      });
      setSugMessage(res.message);
      setSugName("");
      setSugCity("");
      setSugWebsite("");
      setSugDomain("");
    } catch (err) {
      setSugError(err instanceof Error ? err.message : "Submission failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-label text-[11px] text-[#E8262B]">Campus Directory</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0d0d0d]">
            Find your university
          </h1>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setShowSuggest((v) => !v)}>
          <FiPlusCircle className="size-4" /> Can&apos;t find your college?
        </Button>
      </div>

      <div className="relative">
        <FiSearch className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#6f6f6f]" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by university name, acronym (IITD, NST, BITS), or city..."
          className="w-full rounded-xl border border-[#d6d6d3] bg-white py-3 pr-4 pl-10 text-sm focus:border-[#E8262B] focus:outline-none"
        />
      </div>

      {showSuggest && (
        <form
          onSubmit={handleSuggest}
          className="space-y-3 rounded-xl border border-[#e7e7e5] bg-white p-5"
        >
          <h2 className="text-sm font-bold text-[#0d0d0d]">Request a new campus page</h2>
          {sugMessage && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {sugMessage}
            </p>
          )}
          {sugError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{sugError}</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={sugName}
              onChange={(e) => setSugName(e.target.value)}
              placeholder="College or university name"
              className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
            />
            <input
              required
              value={sugCity}
              onChange={(e) => setSugCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
            />
            <input
              required
              value={sugWebsite}
              onChange={(e) => setSugWebsite(e.target.value)}
              placeholder="Official website (https://...)"
              className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
            />
            <input
              required
              value={sugDomain}
              onChange={(e) => setSugDomain(e.target.value)}
              placeholder="Student email domain (e.g. nitk.edu.in)"
              className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
            />
            <input
              required
              maxLength={2}
              value={sugCountry}
              onChange={(e) => setSugCountry(e.target.value.toUpperCase())}
              placeholder="Country ISO (IN, US, GB)"
              className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
            />
          </div>
          <Button type="submit" size="sm">
            Submit to campus queue
          </Button>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-[#6f6f6f]">Searching campuses...</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {campuses.map((c) => (
            <Link
              key={c.id}
              href={`/c/${c.slug}`}
              className="flex items-center gap-3 rounded-xl border border-[#e7e7e5] bg-white p-4 transition-colors hover:border-[#E8262B]"
            >
              <CampusMonogram campusId={c.id} name={c.name} shortName={c.shortName} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#0d0d0d]">{c.name}</p>
                <p className="truncate text-xs text-[#6f6f6f]">
                  {[c.city, c.region, c.countryCode].filter(Boolean).join(", ")}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#E8262B]">
                  {c.status === "live"
                    ? `Live · ${c.memberCount} verified`
                    : `${c.memberCount} of ${c.unlockThreshold} needed`}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="text-sm text-[#6f6f6f]">Loading directory...</p>}>
      <SearchInner />
    </Suspense>
  );
}
