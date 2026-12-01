"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiAlertLine,
  RiCheckLine,
  RiCloseLine,
  RiLock2Line,
  RiRefreshLine,
  RiShieldKeyholeLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { AuditActionModal, EmptyState, Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import { type LegalRevealRow, adminApi, formatDateTime } from "@/lib/api";

export default function LegalRevealPage() {
  const { user, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [requests, setRequests] = useState<LegalRevealRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<
    "pending_second_admin" | "approved" | "rejected" | "all"
  >("pending_second_admin");

  const [targetType, setTargetType] = useState<"post" | "comment">("post");
  const [targetId, setTargetId] = useState("");
  const [legalReference, setLegalReference] = useState("");
  const [reason, setReason] = useState(auditReason);
  const [creating, setCreating] = useState(false);

  const [pendingApproval, setPendingApproval] = useState<{
    row: LegalRevealRow;
    decision: "approved" | "rejected";
  } | null>(null);
  const [approving, setApproving] = useState(false);

  const [revealedResult, setRevealedResult] = useState<{
    userId: string;
    emailHmac: string;
    handle: string | null;
  } | null>(null);

  const isSuperAdmin = user?.role === "super_admin";

  const loadRequests = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    try {
      const res = await adminApi<{ requests: LegalRevealRow[] }>("/admin/legal-reveal");
      setRequests(res.requests);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load legal reveal queue");
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, toast]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      await adminApi("/admin/legal-reveal", {
        method: "POST",
        body: JSON.stringify({
          targetType,
          targetId: targetId.trim(),
          legalReference: legalReference.trim(),
          reason: reason.trim(),
        }),
      });
      toast.success("Legal reveal request logged; awaiting 2nd super_admin approval");
      setTargetId("");
      setLegalReference("");
      await Promise.all([loadRequests(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create legal reveal request");
    } finally {
      setCreating(false);
    }
  }

  async function submitApproval(reasonText: string) {
    if (!pendingApproval) return;
    setApproving(true);
    try {
      const res = await adminApi<{
        ok: boolean;
        revealedAuthor: { userId: string; emailHmac: string; handle: string | null } | null;
      }>(`/admin/legal-reveal/${pendingApproval.row.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ decision: pendingApproval.decision, reason: reasonText }),
      });
      toast.success(`Legal reveal ${pendingApproval.decision}`);
      setPendingApproval(null);
      if (pendingApproval.decision === "approved" && res.revealedAuthor) {
        setRevealedResult(res.revealedAuthor);
      }
      await Promise.all([loadRequests(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setApproving(false);
    }
  }

  const counts = useMemo(() => {
    const map = { pending_second_admin: 0, approved: 0, rejected: 0, all: requests.length };
    for (const r of requests) {
      if (r.status in map) map[r.status as keyof typeof map] += 1;
    }
    return map;
  }, [requests]);

  const filtered = useMemo(() => {
    if (statusTab === "all") return requests;
    return requests.filter((r) => r.status === statusTab);
  }, [requests, statusTab]);

  if (!isSuperAdmin) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiLock2Line size={38} />}
          title="Super Admin Clearance Required"
          sub="Two-admin legal author reveal is strictly restricted to super_admin accounts."
        />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Legal Author Reveal</h1>
          <p className="page-sub">
            Two-admin approval gate before resolving anonymous author metadata for lawful warrants
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadRequests()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      {/* Compliance Warning */}
      <div
        style={{
          marginBottom: 20,
          padding: "12px 16px",
          borderRadius: 10,
          border: "1px solid #FDE68A",
          background: "#FEFCE8",
          color: "#854D0E",
          display: "flex",
          alignItems: "center",
          gap: 10,
          fontSize: 12,
        }}
      >
        <RiAlertLine size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Strict Two-Person Integrity:</strong> The initiating super_admin cannot approve
          their own request. A second distinct super_admin must approve before userId &amp;
          email_hmac are returned.
        </span>
      </div>

      <div className="kr-grid-split">
        {/* Requests List */}
        <div>
          <div className="kr-tabs" style={{ marginBottom: 16 }}>
            {(
              [
                {
                  key: "pending_second_admin",
                  label: "Pending 2nd Admin",
                  count: counts.pending_second_admin,
                },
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
            <TableSkeleton rows={4} />
          ) : (
            <div className="kr-table-wrapper">
              {filtered.length === 0 ? (
                <EmptyState
                  icon={<RiShieldKeyholeLine size={38} />}
                  title="No legal reveal requests"
                  sub="Legal requests requiring dual super_admin sign-off appear here."
                />
              ) : (
                <div className="kr-table-scroll">
                  <table className="kr-table">
                    <thead>
                      <tr>
                        <th>Warrant Reference</th>
                        <th>Target</th>
                        <th>Justification</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((lr) => {
                        const isSelf = lr.requestedBy === user?.id;
                        return (
                          <tr key={lr.id}>
                            <td>
                              <div className="font-mono" style={{ fontWeight: 700, fontSize: 12 }}>
                                {lr.legalReference}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                                {formatDateTime(lr.createdAt)}
                              </div>
                            </td>
                            <td className="font-mono" style={{ fontSize: 11 }}>
                              {lr.targetType}:{lr.targetId.slice(0, 18)}…
                            </td>
                            <td style={{ fontSize: 12 }}>{lr.reason}</td>
                            <td>
                              <StatusBadge
                                label={
                                  lr.status === "pending_second_admin"
                                    ? "Pending 2nd Admin"
                                    : lr.status
                                }
                                variant={
                                  lr.status === "approved"
                                    ? "success"
                                    : lr.status === "rejected"
                                      ? "error"
                                      : "gold"
                                }
                              />
                            </td>
                            <td>
                              {lr.status === "pending_second_admin" ? (
                                isSelf ? (
                                  <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                                    Awaiting 2nd admin
                                  </span>
                                ) : (
                                  <div style={{ display: "inline-flex", gap: 6 }}>
                                    <button
                                      type="button"
                                      className="kr-btn kr-btn-sm kr-btn-danger"
                                      onClick={() =>
                                        setPendingApproval({ row: lr, decision: "approved" })
                                      }
                                    >
                                      <RiCheckLine size={13} /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      className="kr-btn kr-btn-sm"
                                      onClick={() =>
                                        setPendingApproval({ row: lr, decision: "rejected" })
                                      }
                                    >
                                      <RiCloseLine size={13} /> Reject
                                    </button>
                                  </div>
                                )
                              ) : (
                                <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                                  Closed
                                </span>
                              )}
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
        </div>

        {/* Request Form */}
        <div className="kr-card">
          <div className="kr-card-header">
            <span className="kr-card-title">
              <RiLock2Line size={15} /> Initiate Legal Request
            </span>
          </div>
          <form
            onSubmit={handleCreateRequest}
            className="kr-card-body"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Target Type
              </label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as "post" | "comment")}
                className="kr-select"
              >
                <option value="post">post</option>
                <option value="comment">comment</option>
              </select>
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Target UUID
              </label>
              <input
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="01937f54-..."
                className="kr-input font-mono"
                required
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Court / LEA Warrant Reference
              </label>
              <input
                value={legalReference}
                onChange={(e) => setLegalReference(e.target.value)}
                placeholder="SUBPOENA-2026-..."
                className="kr-input"
                required
                minLength={4}
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Audit Reason (min 5 chars)
              </label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="kr-input"
                required
                minLength={5}
              />
            </div>

            <button
              type="submit"
              className="kr-btn kr-btn-primary"
              disabled={creating || !targetId.trim() || legalReference.trim().length < 4}
            >
              {creating ? "Submitting…" : "Request Two-Admin Approval"}
            </button>
          </form>
        </div>
      </div>

      <AuditActionModal
        open={Boolean(pendingApproval)}
        onClose={() => setPendingApproval(null)}
        title={
          pendingApproval?.decision === "approved"
            ? "Approve Legal Author Reveal (2nd Admin)"
            : "Reject Legal Author Reveal"
        }
        description={
          pendingApproval
            ? `Warrant ${pendingApproval.row.legalReference} targeting ${pendingApproval.row.targetType} ${pendingApproval.row.targetId}.`
            : ""
        }
        confirmLabel={pendingApproval?.decision === "approved" ? "Approve & Reveal" : "Reject"}
        confirmVariant={pendingApproval?.decision === "approved" ? "danger" : "primary"}
        defaultReason={auditReason}
        busy={approving}
        onConfirm={submitApproval}
      />

      {/* Revealed Author Modal */}
      <Modal
        open={Boolean(revealedResult)}
        onClose={() => setRevealedResult(null)}
        title="Legal Reveal Result"
        subtitle="Handle strictly in accordance with court / LEA documentation"
        footer={
          <button
            type="button"
            className="kr-btn kr-btn-primary"
            onClick={() => setRevealedResult(null)}
          >
            Close
          </button>
        }
      >
        {revealedResult && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
            <div>
              <span style={{ color: "var(--admin-text-3)", display: "block", fontSize: 11 }}>
                User ID
              </span>
              <code className="font-mono">{revealedResult.userId}</code>
            </div>
            <div>
              <span style={{ color: "var(--admin-text-3)", display: "block", fontSize: 11 }}>
                Handle
              </span>
              <code className="font-mono">
                {revealedResult.handle ? `@${revealedResult.handle}` : "None (alias-only)"}
              </code>
            </div>
            <div>
              <span style={{ color: "var(--admin-text-3)", display: "block", fontSize: 11 }}>
                Email HMAC-SHA256
              </span>
              <code className="font-mono" style={{ wordBreak: "break-all" }}>
                {revealedResult.emailHmac}
              </code>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
