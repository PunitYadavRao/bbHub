"use client";

import { CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiArrowRightLine,
  RiGitMergeLine,
  RiGlobalLine,
  RiRefreshLine,
  RiSearchLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { EmptyState, Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import { type CampusSummary, adminApi, isDataEditorOrStaff, isStaffRole } from "@/lib/api";

const STATUS_BADGE: Record<string, "success" | "gold" | "warning" | "error" | "neutral"> = {
  live: "success",
  seeded: "gold",
  paused: "warning",
  hidden: "neutral",
};

export default function CampusesPage() {
  const { user, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [campuses, setCampuses] = useState<CampusSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusTab, setStatusTab] = useState<"all" | "live" | "seeded" | "paused" | "hidden">(
    "all",
  );
  const [countryFilter, setCountryFilter] = useState("all");

  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeReason, setMergeReason] = useState(auditReason);
  const [merging, setMerging] = useState(false);

  const staff = isStaffRole(user?.role);
  const canMerge = isDataEditorOrStaff(user?.role);

  const loadCampuses = useCallback(
    async (q = search) => {
      setLoading(true);
      try {
        const res = await adminApi<{ campuses: CampusSummary[] }>(
          `/admin/campuses?q=${encodeURIComponent(q)}`,
        );
        setCampuses(res.campuses);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load campuses");
      } finally {
        setLoading(false);
      }
    },
    [search, toast],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCampuses(search);
    }, 220);
    return () => clearTimeout(timer);
  }, [search, loadCampuses]);

  const countries = useMemo(() => {
    const set = new Set(campuses.map((c) => c.countryCode));
    return [...set].sort();
  }, [campuses]);

  const filtered = useMemo(() => {
    return campuses.filter((c) => {
      if (statusTab !== "all" && c.status !== statusTab) return false;
      if (countryFilter !== "all" && c.countryCode !== countryFilter) return false;
      return true;
    });
  }, [campuses, statusTab, countryFilter]);

  const countsByStatus = useMemo(() => {
    const map = { all: campuses.length, live: 0, seeded: 0, paused: 0, hidden: 0 };
    for (const c of campuses) {
      if (c.status in map) {
        map[c.status as keyof typeof map] += 1;
      }
    }
    return map;
  }, [campuses]);

  async function updateStatus(campus: CampusSummary, nextStatus: CampusSummary["status"]) {
    try {
      await adminApi(`/admin/campuses/${campus.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus, reason: auditReason }),
      });
      toast.success(`${campus.name} set to ${nextStatus}`);
      await Promise.all([loadCampuses(search), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update campus status");
    }
  }

  async function submitMerge(e: React.FormEvent) {
    e.preventDefault();
    if (!mergeSourceId.trim() || !mergeTargetId.trim()) return;
    setMerging(true);
    try {
      await adminApi(`/admin/campuses/${mergeSourceId.trim()}/merge`, {
        method: "POST",
        body: JSON.stringify({ targetCampusId: mergeTargetId.trim(), reason: mergeReason.trim() }),
      });
      toast.success("Duplicate campus merged into canonical target");
      setMergeOpen(false);
      setMergeSourceId("");
      setMergeTargetId("");
      await loadCampuses(search);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Merge failed");
    } finally {
      setMerging(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Campuses</h1>
          <p className="page-sub">
            {campuses.length} campuses loaded · Manage unlock status, protected overrides & modules
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="kr-btn" onClick={() => void loadCampuses(search)}>
            <RiRefreshLine size={14} />
            Refresh
          </button>
          {canMerge && (
            <button
              type="button"
              className="kr-btn kr-btn-primary"
              onClick={() => {
                setMergeReason(auditReason);
                setMergeOpen(true);
              }}
            >
              <RiGitMergeLine size={14} />
              Merge Duplicate
            </button>
          )}
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="kr-tabs" style={{ marginBottom: 18 }}>
        {(
          [
            { key: "all", label: "All", count: countsByStatus.all },
            { key: "live", label: "Live", count: countsByStatus.live },
            { key: "seeded", label: "Seeded", count: countsByStatus.seeded },
            { key: "paused", label: "Paused", count: countsByStatus.paused },
            { key: "hidden", label: "Hidden", count: countsByStatus.hidden },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            className={`kr-tab${statusTab === t.key ? " active" : ""}`}
            onClick={() => setStatusTab(t.key)}
          >
            {t.label}
            <span className="kr-tab-count">{t.count}</span>
          </button>
        ))}
      </div>

      {loading && campuses.length === 0 ? (
        <TableSkeleton rows={6} />
      ) : (
        <div className="kr-table-wrapper">
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 320, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campuses by name..."
                className="kr-input"
              />
            </div>

            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="kr-select"
              style={{ width: 150 }}
              aria-label="Filter by country"
            >
              <option value="all">All Countries</option>
              {countries.map((cc) => (
                <option key={cc} value={cc}>
                  {cc}
                </option>
              ))}
            </select>

            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filtered.length} shown
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<RiGlobalLine size={38} />}
              title="No matching campuses"
              sub="Try adjusting your search query or status filter."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Campus</th>
                    <th>Location & TZ</th>
                    <th>Members / Threshold</th>
                    <th>Status</th>
                    <th>Quick Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => {
                    const pct = Math.min(
                      100,
                      Math.round((c.memberCount / Math.max(1, c.unlockThreshold)) * 100),
                    );
                    return (
                      <tr key={c.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <CampusMonogram
                              campusId={c.id}
                              name={c.name}
                              shortName={c.shortName}
                              size={34}
                            />
                            <div style={{ minWidth: 0 }}>
                              <Link
                                href={`/campuses/${c.slug}`}
                                style={{
                                  fontWeight: 600,
                                  color: "var(--admin-text)",
                                  textDecoration: "none",
                                }}
                              >
                                {c.name}
                              </Link>
                              <div
                                className="font-mono"
                                style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                              >
                                /{c.slug} · {c.type}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div style={{ color: "var(--admin-text)" }}>
                            {[c.city, c.region, c.countryCode].filter(Boolean).join(", ")}
                          </div>
                          <div
                            className="font-mono"
                            style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                          >
                            {c.tz}
                          </div>
                        </td>
                        <td>
                          <div style={{ minWidth: 120 }}>
                            <div
                              className="font-mono"
                              style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}
                            >
                              {c.memberCount} / {c.unlockThreshold} ({pct}%)
                            </div>
                            <div
                              style={{
                                height: 5,
                                borderRadius: 99,
                                background: "var(--admin-surface-2)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: "100%",
                                  background:
                                    pct >= 100 ? "var(--admin-success)" : "var(--admin-accent)",
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge
                            label={c.status}
                            variant={STATUS_BADGE[c.status] ?? "neutral"}
                          />
                        </td>
                        <td>
                          {staff ? (
                            <select
                              value={c.status}
                              onChange={(e) =>
                                void updateStatus(c, e.target.value as CampusSummary["status"])
                              }
                              className="kr-select"
                              style={{ width: 112, height: 30, fontSize: 12 }}
                              aria-label={`Change status for ${c.name}`}
                            >
                              <option value="seeded">seeded</option>
                              <option value="live">live</option>
                              <option value="paused">paused</option>
                              <option value="hidden">hidden</option>
                            </select>
                          ) : (
                            <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                              Staff only
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link href={`/campuses/${c.slug}`} className="kr-btn kr-btn-sm">
                            Manage <RiArrowRightLine size={12} />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Merge Duplicate Modal */}
      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge Duplicate Campus"
        subtitle="Moves domains, posts, comments & Q&A rows to the canonical campus and hides the duplicate"
        footer={
          <>
            <button type="button" className="kr-btn" onClick={() => setMergeOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              form="merge-campus-form"
              className="kr-btn kr-btn-danger"
              disabled={
                merging || !mergeSourceId || !mergeTargetId || mergeReason.trim().length < 3
              }
            >
              {merging ? "Merging…" : "Merge Campuses"}
            </button>
          </>
        }
      >
        <form
          id="merge-campus-form"
          onSubmit={submitMerge}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 600,
                textTransform: "uppercase",
                color: "var(--admin-text-3)",
                marginBottom: 6,
              }}
            >
              Duplicate Source Campus (will be hidden)
            </label>
            <select
              value={mergeSourceId}
              onChange={(e) => setMergeSourceId(e.target.value)}
              className="kr-select"
              required
            >
              <option value="">Select duplicate campus…</option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.slug})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 600,
                textTransform: "uppercase",
                color: "var(--admin-text-3)",
                marginBottom: 6,
              }}
            >
              Canonical Target Campus
            </label>
            <select
              value={mergeTargetId}
              onChange={(e) => setMergeTargetId(e.target.value)}
              className="kr-select"
              required
            >
              <option value="">Select canonical target…</option>
              {campuses
                .filter((c) => c.id !== mergeSourceId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.slug})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label
              style={{
                display: "block",
                fontSize: 11,
                fontWeight: 600,
                textTransform: "uppercase",
                color: "var(--admin-text-3)",
                marginBottom: 6,
              }}
            >
              Audit Reason
            </label>
            <input
              value={mergeReason}
              onChange={(e) => setMergeReason(e.target.value)}
              className="kr-input"
              required
              minLength={3}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
