"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiCheckLine,
  RiDeleteBin6Line,
  RiEyeLine,
  RiFlagLine,
  RiForbidLine,
  RiPauseCircleLine,
  RiRefreshLine,
  RiSearchLine,
  RiUserUnfollowLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { AuditActionModal, EmptyState, Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  type AdminReportRow,
  type AuthorHistoryResponse,
  adminApi,
  formatDateTime,
} from "@/lib/api";

type ModAction = "dismiss" | "hold" | "remove" | "warn_author" | "shadowban_author" | "ban_author";

const ACTION_LABELS: Record<ModAction, string> = {
  dismiss: "Dismiss",
  hold: "Hold",
  remove: "Remove",
  warn_author: "Warn Author",
  shadowban_author: "Shadowban",
  ban_author: "Ban Author",
};

export default function ModerationPage() {
  const { auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<"open" | "upheld" | "dismissed" | "all">("open");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [historyModal, setHistoryModal] = useState<AuthorHistoryResponse | null>(null);
  const [historyTab, setHistoryTab] = useState<"posts" | "comments">("posts");

  const [pendingAction, setPendingAction] = useState<{
    reportIds: string[];
    action: ModAction;
    label: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi<{ reports: AdminReportRow[] }>("/admin/reports");
      setReports(res.reports);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load reports");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const counts = useMemo(() => {
    const map = { open: 0, upheld: 0, dismissed: 0, all: reports.length };
    for (const r of reports) {
      if (r.status in map) map[r.status as keyof typeof map] += 1;
    }
    return map;
  }, [reports]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusTab !== "all" && r.status !== statusTab) return false;
      if (
        q &&
        !r.campusName.toLowerCase().includes(q) &&
        !r.reason.toLowerCase().includes(q) &&
        !r.targetId.toLowerCase().includes(q) &&
        !(r.detail ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reports, statusTab, search]);

  const openFilteredIds = useMemo(
    () => filtered.filter((r) => r.status === "open").map((r) => r.id),
    [filtered],
  );

  function toggleSelectAllOpen() {
    const allSelected =
      openFilteredIds.length > 0 && openFilteredIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : openFilteredIds);
  }

  async function inspectAuthor(reportId: string) {
    try {
      const h = await adminApi<AuthorHistoryResponse>(`/admin/reports/${reportId}/author-history`);
      setHistoryModal(h);
      setHistoryTab("posts");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load author history");
    }
  }

  async function executeModeration(reasonText: string) {
    if (!pendingAction) return;
    setSubmitting(true);
    try {
      if (pendingAction.reportIds.length === 1) {
        await adminApi(`/admin/reports/${pendingAction.reportIds[0]}/decide`, {
          method: "POST",
          body: JSON.stringify({ action: pendingAction.action, reason: reasonText }),
        });
      } else {
        await adminApi("/admin/reports/bulk", {
          method: "POST",
          body: JSON.stringify({
            reportIds: pendingAction.reportIds,
            action: pendingAction.action,
            reason: reasonText,
          }),
        });
      }
      toast.success(
        `Applied "${pendingAction.label}" to ${pendingAction.reportIds.length} report(s)`,
      );
      setSelectedIds([]);
      setPendingAction(null);
      await Promise.all([loadReports(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Moderation action failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Moderation Queue</h1>
          <p className="page-sub">
            Weighted community reports · Authors remain sealed behind opaque hashes
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadReports()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      {/* Tabs + Bulk Action Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 18,
        }}
      >
        <div className="kr-tabs">
          {(
            [
              { key: "open", label: "Open", count: counts.open },
              { key: "upheld", label: "Upheld", count: counts.upheld },
              { key: "dismissed", label: "Dismissed", count: counts.dismissed },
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

        {selectedIds.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="kr-btn kr-btn-sm"
              onClick={() =>
                setPendingAction({
                  reportIds: selectedIds,
                  action: "dismiss",
                  label: "Bulk Dismiss",
                })
              }
            >
              <RiCheckLine size={13} /> Dismiss ({selectedIds.length})
            </button>
            <button
              type="button"
              className="kr-btn kr-btn-sm"
              onClick={() =>
                setPendingAction({
                  reportIds: selectedIds,
                  action: "hold",
                  label: "Bulk Hold",
                })
              }
            >
              <RiPauseCircleLine size={13} /> Hold ({selectedIds.length})
            </button>
            <button
              type="button"
              className="kr-btn kr-btn-sm kr-btn-danger"
              onClick={() =>
                setPendingAction({
                  reportIds: selectedIds,
                  action: "remove",
                  label: "Bulk Remove",
                })
              }
            >
              <RiDeleteBin6Line size={13} /> Remove ({selectedIds.length})
            </button>
          </div>
        )}
      </div>

      {loading && reports.length === 0 ? (
        <TableSkeleton rows={6} />
      ) : (
        <div className="kr-table-wrapper">
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 320, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campus, reason, target ID..."
                className="kr-input"
              />
            </div>
            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filtered.length} reports
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<RiFlagLine size={38} />}
              title="No reports in queue"
              sub="Reported posts and comments will appear here sorted by report weight."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>
                      <input
                        type="checkbox"
                        checked={
                          openFilteredIds.length > 0 &&
                          openFilteredIds.every((id) => selectedIds.includes(id))
                        }
                        onChange={toggleSelectAllOpen}
                        aria-label="Select all open reports"
                      />
                    </th>
                    <th>Campus & Target</th>
                    <th>Reason & Detail</th>
                    <th>Weight</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.status === "open" && (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(r.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked
                                  ? [...prev, r.id]
                                  : prev.filter((id) => id !== r.id),
                              )
                            }
                            aria-label={`Select report ${r.id}`}
                          />
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: "var(--admin-text)" }}>
                          {r.campusName}
                        </div>
                        <div
                          className="font-mono"
                          style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                        >
                          {r.targetType}:{r.targetId.slice(0, 18)}…
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          label={r.reason}
                          variant={
                            r.reason === "doxxing" || r.reason === "illegal" ? "error" : "warning"
                          }
                          dot={false}
                        />
                        {r.detail && (
                          <div style={{ fontSize: 12, color: "var(--admin-text-2)", marginTop: 4 }}>
                            {r.detail}
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: "var(--admin-text-3)", marginTop: 2 }}>
                          {formatDateTime(r.createdAt)}
                        </div>
                      </td>
                      <td>
                        <span className="font-mono" style={{ fontWeight: 700 }}>
                          {r.weight}
                        </span>
                      </td>
                      <td>
                        <StatusBadge
                          label={r.status}
                          variant={
                            r.status === "open"
                              ? "warning"
                              : r.status === "upheld"
                                ? "error"
                                : "neutral"
                          }
                        />
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="kr-btn kr-btn-sm"
                            onClick={() => void inspectAuthor(r.id)}
                          >
                            <RiEyeLine size={13} /> Author
                          </button>
                          {r.status === "open" && (
                            <>
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm"
                                onClick={() =>
                                  setPendingAction({
                                    reportIds: [r.id],
                                    action: "dismiss",
                                    label: ACTION_LABELS.dismiss,
                                  })
                                }
                              >
                                Dismiss
                              </button>
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm"
                                onClick={() =>
                                  setPendingAction({
                                    reportIds: [r.id],
                                    action: "hold",
                                    label: ACTION_LABELS.hold,
                                  })
                                }
                              >
                                Hold
                              </button>
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm kr-btn-danger"
                                onClick={() =>
                                  setPendingAction({
                                    reportIds: [r.id],
                                    action: "remove",
                                    label: ACTION_LABELS.remove,
                                  })
                                }
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm"
                                title="Shadowban author"
                                onClick={() =>
                                  setPendingAction({
                                    reportIds: [r.id],
                                    action: "shadowban_author",
                                    label: ACTION_LABELS.shadowban_author,
                                  })
                                }
                              >
                                <RiUserUnfollowLine size={13} /> Shadowban
                              </button>
                              <button
                                type="button"
                                className="kr-btn kr-btn-sm kr-btn-danger"
                                title="Ban author"
                                onClick={() =>
                                  setPendingAction({
                                    reportIds: [r.id],
                                    action: "ban_author",
                                    label: ACTION_LABELS.ban_author,
                                  })
                                }
                              >
                                <RiForbidLine size={13} /> Ban
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Opaque Author History Modal */}
      <Modal
        open={Boolean(historyModal)}
        onClose={() => setHistoryModal(null)}
        title={`Opaque Content History: ${historyModal?.authorRef ?? "Unknown"}`}
        subtitle="Campus moderators only see an opaque hash; real identity remains sealed"
      >
        {historyModal && (
          <div>
            <div className="kr-tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`kr-tab${historyTab === "posts" ? " active" : ""}`}
                onClick={() => setHistoryTab("posts")}
              >
                Posts <span className="kr-tab-count">{historyModal.posts.length}</span>
              </button>
              <button
                type="button"
                className={`kr-tab${historyTab === "comments" ? " active" : ""}`}
                onClick={() => setHistoryTab("comments")}
              >
                Comments <span className="kr-tab-count">{historyModal.comments.length}</span>
              </button>
            </div>

            {historyTab === "posts" ? (
              historyModal.posts.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--admin-text-3)" }}>
                  No posts found for this author in campus scope.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {historyModal.posts.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        border: "1px solid var(--admin-border)",
                        borderRadius: 8,
                        padding: 12,
                        background: "var(--admin-bg)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 4,
                        }}
                      >
                        <StatusBadge
                          label={p.status}
                          variant={p.status === "visible" ? "success" : "error"}
                        />
                        <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                          {formatDateTime(p.createdAt)}
                        </span>
                      </div>
                      {p.title && (
                        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 3 }}>
                          {p.title}
                        </div>
                      )}
                      <div style={{ fontSize: 12, color: "var(--admin-text-2)" }}>{p.body}</div>
                    </div>
                  ))}
                </div>
              )
            ) : historyModal.comments.length === 0 ? (
              <p style={{ fontSize: 12, color: "var(--admin-text-3)" }}>
                No comments found for this author in campus scope.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {historyModal.comments.map((cm) => (
                  <div
                    key={cm.id}
                    style={{
                      border: "1px solid var(--admin-border)",
                      borderRadius: 8,
                      padding: 12,
                      background: "var(--admin-bg)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 4,
                      }}
                    >
                      <StatusBadge
                        label={cm.status}
                        variant={cm.status === "visible" ? "success" : "error"}
                      />
                      <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                        {formatDateTime(cm.createdAt)}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--admin-text-2)" }}>{cm.body}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <AuditActionModal
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        title={pendingAction ? `Confirm ${pendingAction.label}` : "Confirm Moderation"}
        description={
          pendingAction
            ? `Apply "${pendingAction.label}" to ${pendingAction.reportIds.length} report(s).`
            : ""
        }
        confirmLabel={pendingAction?.label ?? "Confirm"}
        confirmVariant={
          pendingAction?.action === "remove" ||
          pendingAction?.action === "ban_author" ||
          pendingAction?.action === "shadowban_author"
            ? "danger"
            : "primary"
        }
        defaultReason={auditReason}
        busy={submitting}
        onConfirm={executeModeration}
      />
    </div>
  );
}
