"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiCheckLine,
  RiForbidLine,
  RiRefreshLine,
  RiSearchLine,
  RiShieldLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import { type AdminDomainRow, adminApi, isDataEditorOrStaff } from "@/lib/api";

export default function DomainsPage() {
  const { user, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [domains, setDomains] = useState<AdminDomainRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<"all" | "active" | "pending" | "blocked">("all");
  const [kindFilter, setKindFilter] = useState<"all" | "student" | "staff" | "alumni">("all");
  const [search, setSearch] = useState("");
  const [busyDomain, setBusyDomain] = useState<string | null>(null);

  const canDecide = isDataEditorOrStaff(user?.role);

  const loadDomains = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi<{ domains: AdminDomainRow[] }>("/admin/domains");
      setDomains(res.domains);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load domains");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadDomains();
  }, [loadDomains]);

  const counts = useMemo(() => {
    const map = { all: domains.length, active: 0, pending: 0, blocked: 0 };
    for (const d of domains) {
      if (d.status in map) map[d.status as keyof typeof map] += 1;
    }
    return map;
  }, [domains]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return domains.filter((d) => {
      if (statusTab !== "all" && d.status !== statusTab) return false;
      if (kindFilter !== "all" && d.kind !== kindFilter) return false;
      if (q && !d.domain.toLowerCase().includes(q) && !d.campusName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [domains, statusTab, kindFilter, search]);

  async function decideDomain(
    row: AdminDomainRow,
    patch: { status: AdminDomainRow["status"]; kind?: AdminDomainRow["kind"] },
  ) {
    setBusyDomain(row.domain);
    try {
      await adminApi(`/admin/domains/${encodeURIComponent(row.domain)}`, {
        method: "PATCH",
        body: JSON.stringify({ ...patch, reason: auditReason }),
      });
      toast.success(`Updated ${row.domain} (${patch.kind ?? row.kind} · ${patch.status})`);
      await Promise.all([loadDomains(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Domain update failed");
    } finally {
      setBusyDomain(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Campus Email Domains</h1>
          <p className="page-sub">
            Approve student, staff, and alumni domains or block shared/unauthorized providers
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadDomains()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      <div className="kr-tabs" style={{ marginBottom: 18 }}>
        {(
          [
            { key: "all", label: "All", count: counts.all },
            { key: "pending", label: "Pending", count: counts.pending },
            { key: "active", label: "Active", count: counts.active },
            { key: "blocked", label: "Blocked", count: counts.blocked },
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

      {loading && domains.length === 0 ? (
        <TableSkeleton rows={6} />
      ) : (
        <div className="kr-table-wrapper">
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 300, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search domain or campus..."
                className="kr-input"
              />
            </div>

            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)}
              className="kr-select"
              style={{ width: 150 }}
              aria-label="Filter by domain kind"
            >
              <option value="all">All Kinds</option>
              <option value="student">student</option>
              <option value="staff">staff</option>
              <option value="alumni">alumni</option>
            </select>

            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filtered.length} domains
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<RiShieldLine size={38} />}
              title="No domains found"
              sub="No campus email domains matched your current filter."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Campus</th>
                    <th>Kind</th>
                    <th>Source</th>
                    <th>OTP Verified</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((d) => (
                    <tr key={d.domain}>
                      <td>
                        <span
                          className="font-mono"
                          style={{ fontWeight: 600, color: "var(--admin-text)" }}
                        >
                          {d.domain}
                        </span>
                      </td>
                      <td style={{ fontWeight: 500 }}>{d.campusName}</td>
                      <td>
                        {canDecide ? (
                          <select
                            value={d.kind}
                            disabled={busyDomain === d.domain}
                            onChange={(e) =>
                              void decideDomain(d, {
                                status: d.status,
                                kind: e.target.value as AdminDomainRow["kind"],
                              })
                            }
                            className="kr-select"
                            style={{ width: 105, height: 30, fontSize: 12 }}
                          >
                            <option value="student">student</option>
                            <option value="staff">staff</option>
                            <option value="alumni">alumni</option>
                          </select>
                        ) : (
                          <StatusBadge label={d.kind} variant="neutral" dot={false} />
                        )}
                      </td>
                      <td>
                        <span className="font-mono" style={{ fontSize: 11 }}>
                          {d.source}
                        </span>
                      </td>
                      <td className="font-mono" style={{ fontWeight: 600 }}>
                        {d.otpVerifiedCount}
                      </td>
                      <td>
                        <StatusBadge
                          label={d.status}
                          variant={
                            d.status === "active"
                              ? "success"
                              : d.status === "pending"
                                ? "warning"
                                : "error"
                          }
                        />
                      </td>
                      <td>
                        {canDecide ? (
                          <div style={{ display: "inline-flex", gap: 6 }}>
                            {d.status !== "active" && (
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm kr-btn-primary"
                                disabled={busyDomain === d.domain}
                                onClick={() => void decideDomain(d, { status: "active" })}
                              >
                                <RiCheckLine size={13} /> Approve
                              </button>
                            )}
                            {d.status !== "blocked" && (
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm kr-btn-danger"
                                disabled={busyDomain === d.domain}
                                onClick={() => void decideDomain(d, { status: "blocked" })}
                              >
                                <RiForbidLine size={13} /> Block
                              </button>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                            Staff / editor only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
