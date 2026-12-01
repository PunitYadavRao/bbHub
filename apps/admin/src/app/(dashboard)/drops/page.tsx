"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RiAddLine, RiFlashlightLine, RiRefreshLine } from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  type AdminDropRow,
  type CampusSummary,
  adminApi,
  formatDateTime,
  isStaffRole,
} from "@/lib/api";

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function DropsPage() {
  const { user, auditReason } = useAdmin();
  const toast = useToast();

  const [drops, setDrops] = useState<AdminDropRow[]>([]);
  const [campuses, setCampuses] = useState<CampusSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [campusId, setCampusId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [opensAt, setOpensAt] = useState(() => toLocalDatetimeValue(new Date()));
  const [closesAt, setClosesAt] = useState(() =>
    toLocalDatetimeValue(new Date(Date.now() + 24 * 60 * 60 * 1000)),
  );
  const [reason, setReason] = useState(auditReason);
  const [submitting, setSubmitting] = useState(false);

  const staff = isStaffRole(user?.role);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, cRes] = await Promise.all([
        adminApi<{ drops: AdminDropRow[] }>("/admin/drops"),
        adminApi<{ campuses: CampusSummary[] }>("/admin/campuses"),
      ]);
      setDrops(dRes.drops);
      setCampuses(cRes.campuses);
      if (!staff && cRes.campuses[0]) {
        setCampusId(cRes.campuses[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load drops");
    } finally {
      setLoading(false);
    }
  }, [staff, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await adminApi("/admin/drops", {
        method: "POST",
        body: JSON.stringify({
          campusId: campusId || null,
          question: question.trim(),
          opensAt: new Date(opensAt).toISOString(),
          closesAt: new Date(closesAt).toISOString(),
          reason: reason.trim(),
        }),
      });
      toast.success("9 PM Drop scheduled");
      setQuestion("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not schedule drop");
    } finally {
      setSubmitting(false);
    }
  }

  const campusNameMap = new Map(campuses.map((c) => [c.id, c.name]));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">9 PM Drops</h1>
          <p className="page-sub">
            Schedule weekly global drops or campus-specific 9 PM prompts with 24-hour crown
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void loadData()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      <div className="kr-grid-split">
        {/* Drops Table */}
        {loading && drops.length === 0 ? (
          <TableSkeleton rows={5} />
        ) : (
          <div className="kr-table-wrapper">
            <div className="kr-table-header">
              <span className="kr-card-title">
                <RiFlashlightLine size={16} style={{ color: "var(--admin-gold)" }} />
                Question Bank ({drops.length})
              </span>
            </div>

            {drops.length === 0 ? (
              <EmptyState
                icon={<RiFlashlightLine size={38} />}
                title="No drops scheduled"
                sub="Schedule a global or campus 9 PM drop prompt on the right."
              />
            ) : (
              <div className="kr-table-scroll">
                <table className="kr-table">
                  <thead>
                    <tr>
                      <th>Scope</th>
                      <th>Question</th>
                      <th>Window</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drops.map((d) => {
                      const now = Date.now();
                      const openMs = new Date(d.opensAt).getTime();
                      const closeMs = new Date(d.closesAt).getTime();
                      const isLive = now >= openMs && now <= closeMs;
                      const isFuture = now < openMs;
                      return (
                        <tr key={d.id}>
                          <td>
                            <StatusBadge
                              label={
                                d.campusId
                                  ? (campusNameMap.get(d.campusId) ?? d.campusId.slice(0, 8))
                                  : "Global Drop"
                              }
                              variant={d.campusId ? "neutral" : "gold"}
                              dot={false}
                            />
                          </td>
                          <td style={{ fontWeight: 500, color: "var(--admin-text)" }}>
                            {d.question}
                          </td>
                          <td style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                            <div>Opens: {formatDateTime(d.opensAt)}</div>
                            <div>Closes: {formatDateTime(d.closesAt)}</div>
                          </td>
                          <td>
                            <StatusBadge
                              label={isLive ? "Active" : isFuture ? "Scheduled" : "Closed"}
                              variant={isLive ? "success" : isFuture ? "info" : "neutral"}
                            />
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

        {/* Schedule Form Card */}
        <div className="kr-card">
          <div className="kr-card-header">
            <span className="kr-card-title">
              <RiAddLine size={16} /> Schedule Drop
            </span>
          </div>
          <form
            onSubmit={handleSchedule}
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
                Scope
              </label>
              <select
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="kr-select"
              >
                {staff && <option value="">Global Weekly Drop (All Campuses)</option>}
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 11,
                  color: "var(--admin-text-3)",
                  marginBottom: 5,
                }}
              >
                <span style={{ fontWeight: 600 }}>Question Prompt</span>
                <span>{question.length} / 280</span>
              </div>
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={280}
                required
                placeholder="What is one campus ritual nobody outside would understand?"
                className="kr-textarea"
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
                Opens At
              </label>
              <input
                type="datetime-local"
                value={opensAt}
                onChange={(e) => setOpensAt(e.target.value)}
                className="kr-input"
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
                Closes At
              </label>
              <input
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="kr-input"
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
                Audit Reason
              </label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="kr-input"
                required
                minLength={3}
              />
            </div>

            <button
              type="submit"
              className="kr-btn kr-btn-primary"
              disabled={submitting || question.trim().length < 5 || reason.trim().length < 3}
            >
              <RiAddLine size={15} />
              {submitting ? "Scheduling…" : "Schedule Drop"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
