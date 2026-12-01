"use client";

import type { CampusSummary } from "@bbhub/contracts";
import { Button } from "@bbhub/ui";
import { useCallback, useEffect, useState } from "react";
import {
  FiActivity,
  FiCheckSquare,
  FiDatabase,
  FiEye,
  FiFlag,
  FiGlobe,
  FiList,
  FiLock,
  FiShield,
  FiTrendingUp,
  FiUsers,
} from "react-icons/fi";
import { GiCrown } from "react-icons/gi";

type TabKey =
  | "growth"
  | "campuses"
  | "domains"
  | "verifications"
  | "moderation"
  | "users"
  | "drops"
  | "imports"
  | "legal"
  | "audit";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function adminApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: "growth", label: "Growth", icon: <FiTrendingUp className="size-4" /> },
  { key: "campuses", label: "Campuses", icon: <FiGlobe className="size-4" /> },
  { key: "domains", label: "Domains", icon: <FiShield className="size-4" /> },
  { key: "verifications", label: "Verification", icon: <FiCheckSquare className="size-4" /> },
  { key: "moderation", label: "Moderation", icon: <FiFlag className="size-4" /> },
  { key: "users", label: "Users", icon: <FiUsers className="size-4" /> },
  { key: "drops", label: "Drops", icon: <GiCrown className="size-4" /> },
  { key: "imports", label: "Imports", icon: <FiDatabase className="size-4" /> },
  { key: "legal", label: "Legal Reveal", icon: <FiLock className="size-4" /> },
  { key: "audit", label: "Audit Log", icon: <FiList className="size-4" /> },
];

export default function AdminDashboardPage() {
  const [tab, setTab] = useState<TabKey>("growth");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState("Routine moderation / ops review");

  const [growth, setGrowth] = useState<{
    summary: {
      totalCampuses: number;
      liveCampuses: number;
      seededCampuses: number;
      totalMembers: number;
    };
    nearUnlock: CampusSummary[];
  } | null>(null);

  const [campuses, setCampuses] = useState<CampusSummary[]>([]);
  const [campusSearch, setCampusSearch] = useState("");
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");

  const [domains, setDomains] = useState<
    Array<{
      domain: string;
      campusName: string;
      kind: string;
      status: string;
      source: string;
      otpVerifiedCount: number;
    }>
  >([]);
  const [verifications, setVerifications] = useState<
    Array<{
      id: string;
      campusName: string;
      method: string;
      proposedDomain: string | null;
      status: string;
      note: string | null;
    }>
  >([]);
  const [reports, setReports] = useState<
    Array<{
      id: string;
      campusName: string;
      targetType: string;
      targetId: string;
      reason: string;
      weight: number;
      status: string;
    }>
  >([]);
  const [selectedReports, setSelectedReports] = useState<string[]>([]);
  const [authorHistory, setAuthorHistory] = useState<{
    authorRef: string | null;
    posts: Array<{ id: string; title: string | null; body: string; status: string }>;
    comments: Array<{ id: string; body: string; status: string }>;
  } | null>(null);

  const [userQuery, setUserQuery] = useState("");
  const [lookedUpUser, setLookedUpUser] = useState<{
    id: string;
    handle: string | null;
    role: string;
    status: string;
    trustLevel: number;
    karma: number;
  } | null>(null);

  const [drops, setDrops] = useState<
    Array<{ id: string; campusId: string | null; question: string; opensAt: string }>
  >([]);
  const [newDropQuestion, setNewDropQuestion] = useState("");

  const [fuzzyQueue, setFuzzyQueue] = useState<
    Array<{
      id: string;
      rawName: string;
      countryCode: string;
      city: string | null;
      domains: string[];
      similarity: number;
      status: string;
    }>
  >([]);
  const [importRuns, setImportRuns] = useState<
    Array<{
      id: string;
      source: string;
      mode: string;
      summary: { newCount: number; changedCount: number; conflictCount: number };
      createdAt: string;
    }>
  >([]);

  const [legalRequests, setLegalRequests] = useState<
    Array<{
      id: string;
      targetType: string;
      targetId: string;
      legalReference: string;
      reason: string;
      status: string;
    }>
  >([]);
  const [legalTargetId, setLegalTargetId] = useState("");
  const [legalRef, setLegalRef] = useState("");

  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: string;
      action: string;
      targetType: string;
      targetId: string;
      reason: string;
      at: string;
    }>
  >([]);

  const loadTab = useCallback(async () => {
    setError(null);
    try {
      if (tab === "growth") {
        setGrowth(await adminApi("/admin/growth"));
      } else if (tab === "campuses") {
        const res = await adminApi<{ campuses: CampusSummary[] }>(
          `/admin/campuses?q=${encodeURIComponent(campusSearch)}`,
        );
        setCampuses(res.campuses);
      } else if (tab === "domains") {
        const res = await adminApi<{ domains: typeof domains }>("/admin/domains");
        setDomains(res.domains);
      } else if (tab === "verifications") {
        const res = await adminApi<{ requests: typeof verifications }>("/admin/verifications");
        setVerifications(res.requests);
      } else if (tab === "moderation") {
        const res = await adminApi<{ reports: typeof reports }>("/admin/reports");
        setReports(res.reports);
      } else if (tab === "drops") {
        const res = await adminApi<{ drops: typeof drops }>("/admin/drops");
        setDrops(res.drops);
      } else if (tab === "imports") {
        const res = await adminApi<{ queue: typeof fuzzyQueue; runs: typeof importRuns }>(
          "/admin/imports/fuzzy",
        );
        setFuzzyQueue(res.queue);
        setImportRuns(res.runs ?? []);
      } else if (tab === "legal") {
        const res = await adminApi<{ requests: typeof legalRequests }>("/admin/legal-reveal");
        setLegalRequests(res.requests);
      } else if (tab === "audit") {
        const res = await adminApi<{ logs: typeof auditLogs }>("/admin/audit");
        setAuditLogs(res.logs);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Admin authentication required. Sign in as staff on BBHub first.",
      );
    }
  }, [tab, campusSearch]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  return (
    <div className="min-h-screen bg-[#f6f6f4]">
      <header className="border-b border-[#e7e7e5] bg-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 items-center justify-center rounded-md bg-[#E8262B] font-mono text-xs font-bold text-white">
              BB
            </span>
            <span className="text-sm font-bold tracking-tight text-[#0d0d0d]">admin.bbhub.app</span>
            <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-[#6f6f6f]">
              Cloudflare Access + Role Gated
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#6f6f6f]">
            <FiActivity className="size-3.5 text-emerald-600" />
            <span>Every action writes to audit_log</span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_1fr]">
        <aside className="space-y-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                tab === t.key
                  ? "bg-[#0d0d0d] text-white"
                  : "text-[#6f6f6f] hover:bg-white hover:text-[#0d0d0d]"
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}

          <div className="mt-6 rounded-xl border border-[#e7e7e5] bg-white p-3">
            <label className="block text-[11px] font-medium text-[#6f6f6f]">
              Required Audit Reason
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#d6d6d3] bg-[#f6f6f4] px-2 py-1.5 text-xs"
            />
          </div>
        </aside>

        <main className="space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              {notice}
            </div>
          )}

          {tab === "growth" && growth && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                {[
                  ["Total Campuses", growth.summary.totalCampuses],
                  ["Live Campuses", growth.summary.liveCampuses],
                  ["Seeded Campuses", growth.summary.seededCampuses],
                  ["Verified Members", growth.summary.totalMembers],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl border border-[#e7e7e5] bg-white p-4"
                  >
                    <p className="font-mono text-[11px] uppercase text-[#6f6f6f]">{label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[#0d0d0d]">{value}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
                <h2 className="text-sm font-bold text-[#0d0d0d]">Seeded Campuses Nearest Unlock</h2>
                <div className="mt-3 space-y-2">
                  {growth.nearUnlock.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-[#e7e7e5] px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-[#0d0d0d]">{c.name}</span>
                      <span className="font-mono text-[#E8262B]">
                        {c.memberCount} / {c.unlockThreshold}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "campuses" && (
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-[#e7e7e5] bg-white p-5">
                <div className="flex gap-2">
                  <input
                    value={campusSearch}
                    onChange={(e) => setCampusSearch(e.target.value)}
                    placeholder="Filter campuses..."
                    className="flex-1 rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
                  />
                  <Button size="sm" onClick={loadTab}>
                    Search
                  </Button>
                </div>
                <div className="divide-y divide-[#e7e7e5]">
                  {campuses.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#0d0d0d]">{c.name}</p>
                        <p className="font-mono text-[#6f6f6f]">
                          {c.id} · {c.slug} · {c.tz} · {c.memberCount} members
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {(["seeded", "live", "paused", "hidden"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={async () => {
                              await adminApi(`/admin/campuses/${c.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ status: st, reason }),
                              });
                              await loadTab();
                            }}
                            className={`rounded px-2 py-1 font-mono uppercase ${
                              c.status === st
                                ? "bg-[#E8262B] text-white"
                                : "border border-[#e7e7e5] text-[#6f6f6f]"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#e7e7e5] bg-white p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#0d0d0d]">Merge Duplicate Campuses</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={mergeSourceId}
                    onChange={(e) => setMergeSourceId(e.target.value)}
                    placeholder="Duplicate campus UUID (hidden after merge)"
                    className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 font-mono text-xs"
                  />
                  <input
                    value={mergeTargetId}
                    onChange={(e) => setMergeTargetId(e.target.value)}
                    placeholder="Canonical target campus UUID"
                    className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={async () => {
                    await adminApi(`/admin/campuses/${mergeSourceId}/merge`, {
                      method: "POST",
                      body: JSON.stringify({ targetCampusId: mergeTargetId, reason }),
                    });
                    setNotice("Campuses merged.");
                    await loadTab();
                  }}
                >
                  Merge Duplicate
                </Button>
              </div>
            </div>
          )}

          {tab === "domains" && (
            <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">Campus Email Domains</h2>
              <div className="mt-3 divide-y divide-[#e7e7e5]">
                {domains.map((d) => (
                  <div key={d.domain} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <p className="font-mono font-semibold text-[#0d0d0d]">{d.domain}</p>
                      <p className="text-[#6f6f6f]">
                        {d.campusName} · {d.kind} · {d.status} · {d.otpVerifiedCount} OTPs
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await adminApi(`/admin/domains/${encodeURIComponent(d.domain)}`, {
                            method: "PATCH",
                            body: JSON.stringify({ status: "active", reason }),
                          });
                          await loadTab();
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await adminApi(`/admin/domains/${encodeURIComponent(d.domain)}`, {
                            method: "PATCH",
                            body: JSON.stringify({ status: "blocked", reason }),
                          });
                          await loadTab();
                        }}
                      >
                        Block
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "verifications" && (
            <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">Verification Queue</h2>
              <div className="mt-3 divide-y divide-[#e7e7e5]">
                {verifications.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#0d0d0d]">
                        {v.campusName} · <span className="font-mono">{v.method}</span> ({v.status})
                      </p>
                      <p className="text-[#6f6f6f]">
                        {v.proposedDomain ?? v.note ?? "ID / Vouch review"}
                      </p>
                    </div>
                    {v.status === "pending" && (
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          onClick={async () => {
                            await adminApi(`/admin/verifications/${v.id}/decide`, {
                              method: "POST",
                              body: JSON.stringify({ decision: "approved", reason }),
                            });
                            await loadTab();
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await adminApi(`/admin/verifications/${v.id}/decide`, {
                              method: "POST",
                              body: JSON.stringify({ decision: "rejected", reason }),
                            });
                            await loadTab();
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "moderation" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#0d0d0d]">Moderation Queue</h2>
                  {selectedReports.length > 0 && (
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await adminApi("/admin/reports/bulk", {
                            method: "POST",
                            body: JSON.stringify({
                              reportIds: selectedReports,
                              action: "dismiss",
                              reason,
                            }),
                          });
                          setSelectedReports([]);
                          await loadTab();
                        }}
                      >
                        Bulk Dismiss ({selectedReports.length})
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await adminApi("/admin/reports/bulk", {
                            method: "POST",
                            body: JSON.stringify({
                              reportIds: selectedReports,
                              action: "remove",
                              reason,
                            }),
                          });
                          setSelectedReports([]);
                          await loadTab();
                        }}
                      >
                        Bulk Remove ({selectedReports.length})
                      </Button>
                    </div>
                  )}
                </div>

                <div className="mt-3 divide-y divide-[#e7e7e5]">
                  {reports.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        {r.status === "open" && (
                          <input
                            type="checkbox"
                            checked={selectedReports.includes(r.id)}
                            onChange={(e) =>
                              setSelectedReports((prev) =>
                                e.target.checked
                                  ? [...prev, r.id]
                                  : prev.filter((id) => id !== r.id),
                              )
                            }
                            className="mt-1 accent-[#E8262B]"
                          />
                        )}
                        <div>
                          <p className="font-semibold text-[#0d0d0d]">
                            {r.campusName} · {r.targetType} ({r.reason}) · weight {r.weight}
                          </p>
                          <p className="font-mono text-[#6f6f6f]">
                            {r.targetId} · {r.status}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            const h = await adminApi<NonNullable<typeof authorHistory>>(
                              `/admin/reports/${r.id}/author-history`,
                            );
                            setAuthorHistory(h);
                          }}
                        >
                          <FiEye className="size-3.5" /> Author history
                        </Button>
                        {r.status === "open" &&
                          (
                            ["dismiss", "hold", "remove", "shadowban_author", "ban_author"] as const
                          ).map((action) => (
                            <Button
                              key={action}
                              size="sm"
                              variant={
                                action.includes("ban") || action === "remove"
                                  ? "danger"
                                  : "secondary"
                              }
                              onClick={async () => {
                                await adminApi(`/admin/reports/${r.id}/decide`, {
                                  method: "POST",
                                  body: JSON.stringify({ action, reason }),
                                });
                                await loadTab();
                              }}
                            >
                              {action}
                            </Button>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {authorHistory && (
                <div className="rounded-xl border border-[#e7e7e5] bg-white p-5 text-xs">
                  <h3 className="font-mono font-bold text-[#0d0d0d]">
                    Opaque Content History: {authorHistory.authorRef ?? "Unknown"}
                  </h3>
                  <p className="mt-1 text-[#6f6f6f]">
                    Campus mods see opaque internal number only; real student identity stays sealed.
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {authorHistory.posts.map((p) => (
                      <li key={p.id} className="rounded bg-[#f6f6f4] p-2">
                        [{p.status}] {p.title ?? p.body.slice(0, 100)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === "users" && (
            <div className="space-y-4 rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">
                Lookup User (by @handle or exact email — hashed on server)
              </h2>
              <div className="flex gap-2">
                <input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="handle or student@college.edu.in"
                  className="flex-1 rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
                />
                <Button
                  size="sm"
                  onClick={async () => {
                    const res = await adminApi<{ user: typeof lookedUpUser }>(
                      `/admin/users/lookup?q=${encodeURIComponent(userQuery)}`,
                    );
                    setLookedUpUser(res.user);
                  }}
                >
                  Lookup
                </Button>
              </div>
              {lookedUpUser && (
                <div className="space-y-3 rounded-lg border border-[#e7e7e5] p-4 text-xs">
                  <p className="font-mono">
                    ID: {lookedUpUser.id} · @{lookedUpUser.handle ?? "alias-only"} · Role:{" "}
                    {lookedUpUser.role} · Status: {lookedUpUser.status} · Trust:{" "}
                    {lookedUpUser.trustLevel}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(["user", "campus_mod", "data_editor", "staff"] as const).map((role) => (
                      <Button
                        key={role}
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await adminApi(`/admin/users/${lookedUpUser.id}`, {
                            method: "PATCH",
                            body: JSON.stringify({ role, reason }),
                          });
                          setLookedUpUser({ ...lookedUpUser, role });
                        }}
                      >
                        Set {role}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "drops" && (
            <div className="space-y-4 rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">9 PM Drop Question Bank</h2>
              <div className="flex gap-2">
                <input
                  value={newDropQuestion}
                  onChange={(e) => setNewDropQuestion(e.target.value)}
                  placeholder="Schedule a global drop question..."
                  className="flex-1 rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm"
                />
                <Button
                  size="sm"
                  onClick={async () => {
                    const now = new Date();
                    const close = new Date(now.getTime() + 24 * 60 * 60 * 1000);
                    await adminApi("/admin/drops", {
                      method: "POST",
                      body: JSON.stringify({
                        campusId: null,
                        question: newDropQuestion,
                        opensAt: now.toISOString(),
                        closesAt: close.toISOString(),
                        reason,
                      }),
                    });
                    setNewDropQuestion("");
                    await loadTab();
                  }}
                >
                  Schedule
                </Button>
              </div>
              <div className="divide-y divide-[#e7e7e5]">
                {drops.map((d) => (
                  <div key={d.id} className="py-2.5 text-xs">
                    <p className="font-medium text-[#0d0d0d]">{d.question}</p>
                    <p className="font-mono text-[#6f6f6f]">
                      {d.campusId ? `Campus ${d.campusId}` : "Global Drop"} · {d.opensAt}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "imports" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#e7e7e5] bg-white p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#0d0d0d]">
                  Monthly Dataset Import (OpenAlex / ROR / Hipo / AISHE)
                </h2>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const res = await adminApi<{ result: Record<string, unknown> }>(
                        "/admin/imports/dry-run",
                        {
                          method: "POST",
                          body: JSON.stringify({ source: "openalex", limit: 50, reason }),
                        },
                      );
                      setNotice(`Dry run complete: ${JSON.stringify(res.result)}`);
                      await loadTab();
                    }}
                  >
                    Dry Run OpenAlex (50)
                  </Button>
                  <Button
                    size="sm"
                    onClick={async () => {
                      const res = await adminApi<{ result: Record<string, unknown> }>(
                        "/admin/imports/apply",
                        {
                          method: "POST",
                          body: JSON.stringify({ source: "openalex", limit: 50, reason }),
                        },
                      );
                      setNotice(`Import applied: ${JSON.stringify(res.result)}`);
                      await loadTab();
                    }}
                  >
                    Apply OpenAlex (50)
                  </Button>
                </div>
                {importRuns.length > 0 && (
                  <div className="divide-y divide-[#e7e7e5] pt-2 text-xs">
                    {importRuns.map((run) => (
                      <div key={run.id} className="py-2 font-mono">
                        [{run.mode}] {run.source} · new={run.summary.newCount} changed=
                        {run.summary.changedCount} conflicts={run.summary.conflictCount}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
                <h2 className="text-sm font-bold text-[#0d0d0d]">Fuzzy-Match Review Queue</h2>
                <div className="mt-3 divide-y divide-[#e7e7e5]">
                  {fuzzyQueue.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#0d0d0d]">
                          {item.rawName} ({item.countryCode})
                        </p>
                        <p className="text-[#6f6f6f]">
                          {item.city ?? "Unknown city"} · Domains:{" "}
                          {item.domains.join(", ") || "none"} · {item.status}
                        </p>
                      </div>
                      {item.status === "pending" && (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            onClick={async () => {
                              await adminApi(`/admin/imports/fuzzy/${item.id}/decide`, {
                                method: "POST",
                                body: JSON.stringify({ decision: "created_new", reason }),
                              });
                              await loadTab();
                            }}
                          >
                            Create Campus
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              await adminApi(`/admin/imports/fuzzy/${item.id}/decide`, {
                                method: "POST",
                                body: JSON.stringify({ decision: "rejected", reason }),
                              });
                              await loadTab();
                            }}
                          >
                            Reject
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "legal" && (
            <div className="space-y-4 rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">
                Two-Admin Legal Author Reveal (super_admin only)
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  value={legalTargetId}
                  onChange={(e) => setLegalTargetId(e.target.value)}
                  placeholder="Post UUID"
                  className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 font-mono text-xs"
                />
                <input
                  value={legalRef}
                  onChange={(e) => setLegalRef(e.target.value)}
                  placeholder="Court / LEA Warrant Reference"
                  className="rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-xs"
                />
              </div>
              <Button
                size="sm"
                onClick={async () => {
                  await adminApi("/admin/legal-reveal", {
                    method: "POST",
                    body: JSON.stringify({
                      targetType: "post",
                      targetId: legalTargetId,
                      legalReference: legalRef,
                      reason,
                    }),
                  });
                  setNotice("Legal reveal requested; requires second super_admin approval.");
                  await loadTab();
                }}
              >
                Request Two-Admin Approval
              </Button>
              <div className="divide-y divide-[#e7e7e5] text-xs">
                {legalRequests.map((lr) => (
                  <div key={lr.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-mono font-semibold">
                        {lr.legalReference} · {lr.targetId}
                      </p>
                      <p className="text-[#6f6f6f]">
                        {lr.status} · {lr.reason}
                      </p>
                    </div>
                    {lr.status === "pending_second_admin" && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          const res = await adminApi<{ revealedAuthor: unknown }>(
                            `/admin/legal-reveal/${lr.id}/approve`,
                            {
                              method: "POST",
                              body: JSON.stringify({ decision: "approved", reason }),
                            },
                          );
                          setNotice(`Approved: ${JSON.stringify(res.revealedAuthor)}`);
                          await loadTab();
                        }}
                      >
                        Approve as 2nd Admin
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "audit" && (
            <div className="rounded-xl border border-[#e7e7e5] bg-white p-5">
              <h2 className="text-sm font-bold text-[#0d0d0d]">Append-Only Audit Log</h2>
              <div className="mt-3 divide-y divide-[#e7e7e5]">
                {auditLogs.map((l) => (
                  <div key={l.id} className="py-2.5 text-xs">
                    <p className="font-mono font-semibold text-[#0d0d0d]">
                      {l.action} · {l.targetType}:{l.targetId}
                    </p>
                    <p className="text-[#6f6f6f]">
                      Reason: {l.reason} · {l.at}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
