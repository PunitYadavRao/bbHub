"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RiCodeSSlashLine,
  RiFileList3Line,
  RiLock2Line,
  RiRefreshLine,
  RiSearchLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { ModerationEventsLog } from "@/components/moderation-events-log";
import { useToast } from "@/components/toast";
import { EmptyState, Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  type AuditLogRow,
  adminApi,
  formatDateTime,
  isModeratorRole,
  isStaffRole,
} from "@/lib/api";

function AdminActionsLog() {
  const { user } = useAdmin();
  const toast = useToast();

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [inspectLog, setInspectLog] = useState<AuditLogRow | null>(null);

  const staff = isStaffRole(user?.role);

  const loadLogs = useCallback(async () => {
    if (!staff) return;
    setLoading(true);
    try {
      const res = await adminApi<{ logs: AuditLogRow[] }>("/admin/audit");
      setLogs(res.logs);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load audit log");
    } finally {
      setLoading(false);
    }
  }, [staff, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const categories = [
    "all",
    "campus",
    "domain",
    "verification",
    "moderation",
    "user",
    "drop",
    "import",
    "legal_reveal",
  ];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (category !== "all" && !l.action.startsWith(category)) return false;
      if (
        q &&
        !l.action.toLowerCase().includes(q) &&
        !l.targetType.toLowerCase().includes(q) &&
        !l.targetId.toLowerCase().includes(q) &&
        !l.reason.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, category, search]);

  if (!staff) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiLock2Line size={38} />}
          title="Staff Clearance Required"
          sub="The append-only audit log is restricted to staff and super_admin roles."
        />
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button type="button" className="kr-btn kr-btn-sm" onClick={() => void loadLogs()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      <div className="kr-tabs" style={{ marginBottom: 18 }}>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`kr-tab${category === cat ? " active" : ""}`}
            onClick={() => setCategory(cat)}
          >
            {cat === "all" ? "All" : cat.replace("_", " ")}
          </button>
        ))}
      </div>

      {loading && logs.length === 0 ? (
        <TableSkeleton rows={7} />
      ) : (
        <div className="kr-table-wrapper">
          <div className="kr-table-header">
            <div className="kr-input-with-icon" style={{ width: 340, maxWidth: "100%" }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search action, target ID, or reason..."
                className="kr-input"
              />
            </div>
            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
              {filtered.length} entries
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<RiFileList3Line size={38} />}
              title="No audit events matched"
              sub="Try clearing your search or category filter."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Reason</th>
                    <th>Actor</th>
                    <th>Timestamp</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <StatusBadge
                          label={l.action}
                          variant={
                            l.action.includes("ban") ||
                            l.action.includes("remove") ||
                            l.action.includes("legal")
                              ? "error"
                              : l.action.includes("approve") || l.action.includes("create")
                                ? "success"
                                : "neutral"
                          }
                          dot={false}
                        />
                      </td>
                      <td className="font-mono" style={{ fontSize: 11 }}>
                        {l.targetType}:{l.targetId}
                      </td>
                      <td style={{ fontSize: 12, color: "var(--admin-text)" }}>{l.reason}</td>
                      <td
                        className="font-mono"
                        style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                      >
                        {l.actorId.slice(0, 12)}…
                      </td>
                      <td
                        style={{ fontSize: 12, color: "var(--admin-text-3)", whiteSpace: "nowrap" }}
                      >
                        {formatDateTime(l.at)}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="kr-btn kr-btn-sm"
                          onClick={() => setInspectLog(l)}
                        >
                          <RiCodeSSlashLine size={13} /> Payload
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(inspectLog)}
        onClose={() => setInspectLog(null)}
        title={`Audit Event: ${inspectLog?.action ?? ""}`}
        subtitle={inspectLog ? `${inspectLog.targetType}:${inspectLog.targetId}` : undefined}
      >
        {inspectLog && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 12 }}>
            <div>
              <strong style={{ display: "block", marginBottom: 4 }}>Reason</strong>
              <p style={{ margin: 0, color: "var(--admin-text-2)" }}>{inspectLog.reason}</p>
            </div>
            <div>
              <strong style={{ display: "block", marginBottom: 4 }}>Before Snapshot</strong>
              <pre
                className="font-mono"
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 8,
                  background: "var(--admin-surface-2)",
                  overflowX: "auto",
                  fontSize: 11,
                }}
              >
                {JSON.stringify(inspectLog.before, null, 2) ?? "null"}
              </pre>
            </div>
            <div>
              <strong style={{ display: "block", marginBottom: 4 }}>After Snapshot</strong>
              <pre
                className="font-mono"
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 8,
                  background: "var(--admin-surface-2)",
                  overflowX: "auto",
                  fontSize: 11,
                }}
              >
                {JSON.stringify(inspectLog.after, null, 2) ?? "null"}
              </pre>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function AuditLogPage() {
  const { user } = useAdmin();
  const staff = isStaffRole(user?.role);
  const moderator = isModeratorRole(user?.role);
  const [tab, setTab] = useState<"events" | "actions">(moderator ? "events" : "actions");

  if (!moderator && !staff) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiLock2Line size={38} />}
          title="Moderator access required"
          sub="The audit log is for moderators and staff."
        />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <p className="page-sub">
            Every model, system and moderator decision, plus every staff change. Append-only.
          </p>
        </div>
      </div>
      <div className="kr-tabs" style={{ marginBottom: 18 }}>
        {moderator && (
          <button
            type="button"
            className={`kr-tab${tab === "events" ? " active" : ""}`}
            onClick={() => setTab("events")}
          >
            Moderation events
          </button>
        )}
        {staff && (
          <button
            type="button"
            className={`kr-tab${tab === "actions" ? " active" : ""}`}
            onClick={() => setTab("actions")}
          >
            Admin actions
          </button>
        )}
      </div>
      {tab === "events" && moderator ? <ModerationEventsLog /> : <AdminActionsLog />}
    </div>
  );
}
