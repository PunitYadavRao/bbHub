"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiCheckDoubleLine,
  RiCheckLine,
  RiCloseLine,
  RiRefreshLine,
  RiSearchLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { AuditActionModal, EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import { type AdminVerificationRow, adminApi, formatDateTime } from "@/lib/api";

export default function VerificationsPage() {
  const { auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [requests, setRequests] = useState<AdminVerificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<"pending" | "approved" | "rejected" | "all">(
    "pending",
  );
  const [methodFilter, setMethodFilter] = useState<"all" | "domain_proposal" | "id_card" | "vouch">(
    "all",
  );
  const [search, setSearch] = useState("");

  const [pendingDecision, setPendingDecision] = useState<{
    row: AdminVerificationRow;
    decision: "approved" | "rejected";
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadVerifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi<{ requests: AdminVerificationRow[] }>("/admin/verifications");
      setRequests(res.requests);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load verification queue");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadVerifications();
  }, [loadVerifications]);

  const counts = useMemo(() => {
    const map = { pending: 0, approved: 0, rejected: 0, all: requests.length };
    for (const r of requests) {
      if (r.status in map) map[r.status as keyof typeof map] += 1;
    }
    return map;
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusTab !== "all" && r.status !== statusTab) return false;
      if (methodFilter !== "all" && r.method !== methodFilter) return false;
      if (
        q &&
        !r.campusName.toLowerCase().includes(q) &&
        !(r.proposedDomain ?? "").toLowerCase().includes(q) &&
        !(r.note ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [requests, statusTab, methodFilter, search]);

  async function submitDecision(reasonText: string) {
    if (!pendingDecision) return;
    setSubmitting(true);
    try {
      await adminApi(`/admin/verifications/${pendingDecision.row.id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision: pendingDecision.decision,
          reason: reasonText,
        }),
      });
      toast.success(
        `Verification ${pendingDecision.decision} for ${pendingDecision.row.campusName}`,
      );
      setPendingDecision(null);
      await Promise.all([loadVerifications(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Decision failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Verification Queue</h1>
          <p className="page-sub">
            Review ID card uploads, domain proposals, and peer vouches · ID evidence is purged on
            decision
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadVerifications()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      <div className="kr-tabs" style={{ marginBottom: 18 }}>
        {(
          [
            { key: "pending", label: "Pending", count: counts.pending },
            { key: "approved", label: "Approved", count: counts.approved },
            { key: "rejected", label: "Rejected", count: counts.rejected },
            { key: "all", label: "All", count: counts.all },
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

      {loading && requests.length === 0 ? (
        <TableSkeleton rows={6} />
      ) : (
        <div className="kr-table-wrapper">
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 300, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campus, domain, or note..."
                className="kr-input"
              />
            </div>

            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)}
              className="kr-select"
              style={{ width: 170 }}
              aria-label="Filter by method"
            >
              <option value="all">All Methods</option>
              <option value="domain_proposal">Domain Proposal</option>
              <option value="id_card">ID Card</option>
              <option value="vouch">Peer Vouch</option>
            </select>

            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filtered.length} requests
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<RiCheckDoubleLine size={38} />}
              title="Verification queue is clear"
              sub="No verification requests matched this filter."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Campus</th>
                    <th>Method</th>
                    <th>Evidence / Detail</th>
                    <th>Submitted</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((v) => (
                    <tr key={v.id}>
                      <td style={{ fontWeight: 600, color: "var(--admin-text)" }}>
                        {v.campusName}
                      </td>
                      <td>
                        <StatusBadge
                          label={v.method.replace("_", " ")}
                          variant={
                            v.method === "id_card"
                              ? "info"
                              : v.method === "domain_proposal"
                                ? "gold"
                                : "neutral"
                          }
                          dot={false}
                        />
                      </td>
                      <td>
                        <div style={{ fontSize: 12 }}>
                          {v.proposedDomain && (
                            <div className="font-mono" style={{ fontWeight: 600 }}>
                              {v.proposedDomain}
                            </div>
                          )}
                          {v.evidenceKey && (
                            <div
                              className="font-mono"
                              style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                            >
                              Private Key: {v.evidenceKey}
                            </div>
                          )}
                          {v.method === "vouch" && (
                            <div style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                              Vouch approvals: {v.vouchApprovals?.length ?? 0} / 2
                            </div>
                          )}
                          {v.note && (
                            <div style={{ color: "var(--admin-text-2)", marginTop: 2 }}>
                              {v.note}
                            </div>
                          )}
                          {!v.proposedDomain && !v.evidenceKey && !v.note && (
                            <span style={{ color: "var(--admin-text-3)" }}>—</span>
                          )}
                        </div>
                      </td>
                      <td style={{ fontSize: 12, color: "var(--admin-text-3)" }}>
                        {formatDateTime(v.createdAt)}
                      </td>
                      <td>
                        <StatusBadge
                          label={v.status}
                          variant={
                            v.status === "approved"
                              ? "success"
                              : v.status === "rejected"
                                ? "error"
                                : "warning"
                          }
                        />
                      </td>
                      <td>
                        {v.status === "pending" ? (
                          <div style={{ display: "inline-flex", gap: 6 }}>
                            <button
                              type="button"
                              className="kr-btn kr-btn-sm kr-btn-primary"
                              onClick={() => setPendingDecision({ row: v, decision: "approved" })}
                            >
                              <RiCheckLine size={13} /> Approve
                            </button>
                            <button
                              type="button"
                              className="kr-btn kr-btn-sm kr-btn-danger"
                              onClick={() => setPendingDecision({ row: v, decision: "rejected" })}
                            >
                              <RiCloseLine size={13} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                            Decided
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

      <AuditActionModal
        open={Boolean(pendingDecision)}
        onClose={() => setPendingDecision(null)}
        title={
          pendingDecision?.decision === "approved"
            ? "Approve Verification Request"
            : "Reject Verification Request"
        }
        description={
          pendingDecision
            ? `${pendingDecision.decision === "approved" ? "Grant" : "Deny"} ${pendingDecision.row.method.replace("_", " ")} verification for ${pendingDecision.row.campusName}. Any uploaded ID card key will be cleared immediately.`
            : ""
        }
        confirmLabel={pendingDecision?.decision === "approved" ? "Approve" : "Reject"}
        confirmVariant={pendingDecision?.decision === "rejected" ? "danger" : "primary"}
        defaultReason={auditReason}
        busy={submitting}
        onConfirm={submitDecision}
      />
    </div>
  );
}
