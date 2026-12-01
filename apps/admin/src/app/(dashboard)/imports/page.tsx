"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiCheckLine,
  RiCloseLine,
  RiDatabase2Line,
  RiGitMergeLine,
  RiHistoryLine,
  RiLock2Line,
  RiPlayLine,
  RiRefreshLine,
  RiSearchLine,
  RiUploadCloud2Line,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { AuditActionModal, EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  type FuzzyQueueItem,
  type ImportRunRow,
  adminApi,
  formatDateTime,
  isDataEditorOrStaff,
} from "@/lib/api";

type SourceOption = "openalex" | "ror" | "hipo" | "aishe" | "all";

export default function ImportsPage() {
  const { user, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [queue, setQueue] = useState<FuzzyQueueItem[]>([]);
  const [runs, setRuns] = useState<ImportRunRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [source, setSource] = useState<SourceOption>("openalex");
  const [limit, setLimit] = useState(50);
  const [runningMode, setRunningMode] = useState<"dry-run" | "apply" | null>(null);
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(null);

  const [statusTab, setStatusTab] = useState<
    "pending" | "created_new" | "merged" | "rejected" | "all"
  >("pending");
  const [search, setSearch] = useState("");
  const [pendingDecision, setPendingDecision] = useState<{
    item: FuzzyQueueItem;
    decision: "created_new" | "merged" | "rejected";
  } | null>(null);
  const [deciding, setDeciding] = useState(false);

  const canAccess = isDataEditorOrStaff(user?.role);

  const loadImports = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      const res = await adminApi<{ queue: FuzzyQueueItem[]; runs: ImportRunRow[] }>(
        "/admin/imports/fuzzy",
      );
      setQueue(res.queue);
      setRuns(res.runs ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load import queue");
    } finally {
      setLoading(false);
    }
  }, [canAccess, toast]);

  useEffect(() => {
    void loadImports();
  }, [loadImports]);

  async function triggerRun(mode: "dry-run" | "apply") {
    setRunningMode(mode);
    setLastResult(null);
    try {
      const res = await adminApi<{ ok: boolean; result: Record<string, unknown> }>(
        `/admin/imports/${mode}`,
        {
          method: "POST",
          body: JSON.stringify({ source, limit, reason: auditReason }),
        },
      );
      setLastResult(res.result);
      toast.success(
        mode === "dry-run"
          ? `Dry-run completed for ${source} (limit ${limit})`
          : `Import applied for ${source} (limit ${limit})`,
      );
      await Promise.all([loadImports(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Import ${mode} failed`);
    } finally {
      setRunningMode(null);
    }
  }

  async function decideFuzzy(reasonText: string) {
    if (!pendingDecision) return;
    setDeciding(true);
    try {
      await adminApi(`/admin/imports/fuzzy/${pendingDecision.item.id}/decide`, {
        method: "POST",
        body: JSON.stringify({ decision: pendingDecision.decision, reason: reasonText }),
      });
      toast.success(`Fuzzy match marked "${pendingDecision.decision}"`);
      setPendingDecision(null);
      await Promise.all([loadImports(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fuzzy decision failed");
    } finally {
      setDeciding(false);
    }
  }

  const counts = useMemo(() => {
    const map = { pending: 0, created_new: 0, merged: 0, rejected: 0, all: queue.length };
    for (const item of queue) {
      if (item.status in map) map[item.status as keyof typeof map] += 1;
    }
    return map;
  }, [queue]);

  const filteredQueue = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queue.filter((item) => {
      if (statusTab !== "all" && item.status !== statusTab) return false;
      if (
        q &&
        !item.rawName.toLowerCase().includes(q) &&
        !(item.city ?? "").toLowerCase().includes(q) &&
        !item.countryCode.toLowerCase().includes(q) &&
        !item.domains.some((d) => d.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [queue, statusTab, search]);

  if (!canAccess) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiLock2Line size={38} />}
          title="Staff or Data Editor Required"
          sub="Dataset ingestion and fuzzy-match triage are restricted to data_editor, staff, and super_admin roles."
        />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dataset Imports</h1>
          <p className="page-sub">
            Monthly university pipeline (OpenAlex, ROR, Hipo, AISHE) · Manual overrides remain
            protected
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadImports()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      {/* Pipeline Controls Card */}
      <div className="kr-card" style={{ marginBottom: 20 }}>
        <div className="kr-card-header">
          <span className="kr-card-title">
            <RiUploadCloud2Line size={16} /> Run Dataset Ingestion
          </span>
        </div>
        <div className="kr-card-body">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              alignItems: "flex-end",
            }}
          >
            <div style={{ minWidth: 180 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Source Dataset
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as SourceOption)}
                className="kr-select"
              >
                <option value="openalex">OpenAlex (education)</option>
                <option value="ror">ROR Dump</option>
                <option value="hipo">Hipo Domains</option>
                <option value="aishe">AISHE India</option>
                <option value="all">All Sources</option>
              </select>
            </div>

            <div style={{ minWidth: 130 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                Batch Limit
              </label>
              <select
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="kr-select"
              >
                <option value={50}>50 rows</option>
                <option value={100}>100 rows</option>
                <option value={250}>250 rows</option>
                <option value={500}>500 rows</option>
              </select>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="kr-btn"
                disabled={runningMode !== null}
                onClick={() => void triggerRun("dry-run")}
              >
                <RiPlayLine size={14} />
                {runningMode === "dry-run" ? "Running Dry-Run…" : "Dry-Run Preview"}
              </button>
              <button
                type="button"
                className="kr-btn kr-btn-primary"
                disabled={runningMode !== null}
                onClick={() => void triggerRun("apply")}
              >
                <RiDatabase2Line size={14} />
                {runningMode === "apply" ? "Applying Import…" : "Apply Import"}
              </button>
            </div>
          </div>

          {lastResult && (
            <div
              style={{
                marginTop: 14,
                padding: 12,
                borderRadius: 8,
                background: "var(--admin-success-dim)",
                color: "var(--admin-success)",
                fontSize: 12,
              }}
            >
              <strong style={{ display: "block", marginBottom: 4 }}>Latest Run Output</strong>
              <span className="font-mono">{JSON.stringify(lastResult)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Fuzzy Match Review Queue */}
      <div className="kr-tabs" style={{ marginBottom: 16 }}>
        {(
          [
            { key: "pending", label: "Pending", count: counts.pending },
            { key: "created_new", label: "Created New", count: counts.created_new },
            { key: "merged", label: "Merged", count: counts.merged },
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

      {loading && queue.length === 0 ? (
        <TableSkeleton rows={5} />
      ) : (
        <div className="kr-table-wrapper" style={{ marginBottom: 24 }}>
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 320, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search institution, city, or domain..."
                className="kr-input"
              />
            </div>
            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filteredQueue.length} items
            </span>
          </div>

          {filteredQueue.length === 0 ? (
            <EmptyState
              icon={<RiDatabase2Line size={38} />}
              title="Fuzzy review queue is empty"
              sub="Low-confidence institution matches (< 0.6 pg_trgm similarity) and user suggestions land here."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th>City / Country</th>
                    <th>Domains</th>
                    <th>Similarity</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQueue.map((item) => (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 600, color: "var(--admin-text)" }}>
                        {item.rawName}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {[item.city ?? "Unknown city", item.countryCode].join(", ")}
                      </td>
                      <td className="font-mono" style={{ fontSize: 11 }}>
                        {item.domains.length > 0 ? item.domains.join(", ") : "—"}
                      </td>
                      <td className="font-mono" style={{ fontWeight: 600 }}>
                        {Math.round(item.similarity * 100)}%
                      </td>
                      <td>
                        <StatusBadge
                          label={item.status}
                          variant={
                            item.status === "pending"
                              ? "warning"
                              : item.status === "rejected"
                                ? "error"
                                : "success"
                          }
                        />
                      </td>
                      <td>
                        {item.status === "pending" ? (
                          <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="kr-btn kr-btn-sm kr-btn-primary"
                              onClick={() => setPendingDecision({ item, decision: "created_new" })}
                            >
                              <RiCheckLine size={13} /> Create
                            </button>
                            <button
                              type="button"
                              className="kr-btn kr-btn-sm"
                              onClick={() => setPendingDecision({ item, decision: "merged" })}
                            >
                              <RiGitMergeLine size={13} /> Merged
                            </button>
                            <button
                              type="button"
                              className="kr-btn kr-btn-sm kr-btn-danger"
                              onClick={() => setPendingDecision({ item, decision: "rejected" })}
                            >
                              <RiCloseLine size={13} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                            Reviewed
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

      {/* Import Run History */}
      <div className="kr-table-wrapper">
        <div className="kr-table-header">
          <span className="kr-card-title">
            <RiHistoryLine size={16} /> Import Run History ({runs.length})
          </span>
        </div>
        {runs.length === 0 ? (
          <EmptyState
            icon={<RiHistoryLine size={34} />}
            title="No import runs recorded"
            sub="Run a dry-run preview or apply an import above to record ingestion metrics."
          />
        ) : (
          <div className="kr-table-scroll">
            <table className="kr-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Mode</th>
                  <th>New</th>
                  <th>Changed</th>
                  <th>Conflicts</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="font-mono" style={{ fontWeight: 600 }}>
                      {run.source}
                    </td>
                    <td>
                      <StatusBadge
                        label={run.mode}
                        variant={run.mode === "applied" ? "success" : "info"}
                      />
                    </td>
                    <td className="font-mono">{run.summary.newCount}</td>
                    <td className="font-mono">{run.summary.changedCount}</td>
                    <td className="font-mono">{run.summary.conflictCount}</td>
                    <td style={{ fontSize: 12, color: "var(--admin-text-3)" }}>
                      {formatDateTime(run.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AuditActionModal
        open={Boolean(pendingDecision)}
        onClose={() => setPendingDecision(null)}
        title={`Fuzzy Match Decision: ${pendingDecision?.decision ?? ""}`}
        description={
          pendingDecision
            ? `Record "${pendingDecision.decision}" for ${pendingDecision.item.rawName} (${pendingDecision.item.countryCode}).`
            : ""
        }
        confirmLabel="Confirm Decision"
        confirmVariant={pendingDecision?.decision === "rejected" ? "danger" : "primary"}
        defaultReason={auditReason}
        busy={deciding}
        onConfirm={decideFuzzy}
      />
    </div>
  );
}
