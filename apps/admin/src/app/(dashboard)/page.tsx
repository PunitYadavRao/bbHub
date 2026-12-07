"use client";

import { CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import React, { useCallback, useEffect, useState } from "react";
import {
  RiArrowRightLine,
  RiCheckDoubleLine,
  RiDatabase2Line,
  RiFileList3Line,
  RiFlagLine,
  RiFlashlightLine,
  RiGlobalLine,
  RiGroupLine,
  RiPulseLine,
  RiShieldLine,
  RiTimeLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { ModerationOverviewCard } from "@/components/moderation-overview";
import { useToast } from "@/components/toast";
import { EmptyState, StatCard, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  type AdminDropRow,
  type AuditLogRow,
  type GrowthData,
  adminApi,
  isDataEditorOrStaff,
  isModeratorRole,
  isStaffRole,
  timeAgo,
} from "@/lib/api";

export default function DashboardPage() {
  const { user, counts, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [growth, setGrowth] = useState<GrowthData | null>(null);
  const [drops, setDrops] = useState<AdminDropRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  const staff = isStaffRole(user?.role);
  const dataEditor = isDataEditorOrStaff(user?.role);
  const moderator = isModeratorRole(user?.role);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, dRes, aRes] = await Promise.allSettled([
        adminApi<GrowthData>("/admin/growth"),
        adminApi<{ drops: AdminDropRow[] }>("/admin/drops"),
        staff
          ? adminApi<{ logs: AuditLogRow[] }>("/admin/audit")
          : Promise.resolve({ logs: [] as AuditLogRow[] }),
      ]);

      if (gRes.status === "fulfilled") setGrowth(gRes.value);
      if (dRes.status === "fulfilled") setDrops(dRes.value.drops.slice(0, 5));
      if (aRes.status === "fulfilled") setAuditLogs(aRes.value.logs.slice(0, 8));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [staff, toast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function promoteCampusLive(campusId: string, campusName: string) {
    try {
      await adminApi(`/admin/campuses/${campusId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "live", reason: auditReason }),
      });
      toast.success(`${campusName} promoted to live`);
      await Promise.all([loadDashboard(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update campus status");
    }
  }

  const totalCampuses = growth?.summary.totalCampuses ?? 0;
  const liveCampuses = growth?.summary.liveCampuses ?? 0;
  const seededCampuses = growth?.summary.seededCampuses ?? 0;
  const totalMembers = growth?.summary.totalMembers ?? 0;
  const livePct = totalCampuses > 0 ? Math.round((liveCampuses / totalCampuses) * 100) : 0;

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Command Center</h1>
          <p className="page-sub">
            Global campus unlock velocity, moderation SLA, and operations feed
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href="/drops?new=1" className="kr-btn">
            <RiFlashlightLine size={14} />
            Schedule 9 PM Drop
          </Link>
          {dataEditor && (
            <Link href="/imports" className="kr-btn kr-btn-primary">
              <RiDatabase2Line size={14} />
              Dataset Imports
            </Link>
          )}
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="kr-stats-grid">
        <StatCard
          label="Live Campuses"
          value={liveCampuses}
          sub={`${livePct}% of ${totalCampuses} total (${seededCampuses} seeded)`}
          icon={<RiGlobalLine size={18} />}
          variant="success"
          trend="up"
        />
        <StatCard
          label="Verified Members"
          value={totalMembers.toLocaleString("en-IN")}
          sub="Across active & seeded campuses"
          icon={<RiGroupLine size={18} />}
          variant="default"
          trend="up"
        />
        <StatCard
          label="Open Reports"
          value={counts.openReports}
          sub={counts.openReports > 0 ? "Needs moderator review" : "Moderation queue clear"}
          icon={<RiFlagLine size={18} />}
          variant={counts.openReports > 0 ? "error" : "success"}
        />
        <StatCard
          label="Pending Queues"
          value={counts.pendingVerifications + counts.pendingDomains + counts.pendingFuzzy}
          sub={`${counts.pendingVerifications} verify · ${counts.pendingDomains} domain · ${counts.pendingFuzzy} fuzzy`}
          icon={<RiCheckDoubleLine size={18} />}
          variant={counts.pendingVerifications + counts.pendingDomains > 0 ? "gold" : "default"}
        />
      </div>

      {moderator && <ModerationOverviewCard />}

      {/* Main Split Workspace */}
      <div className="kr-grid-split">
        {/* Left Column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {loading && !growth ? (
            <TableSkeleton rows={5} />
          ) : (
            <div className="kr-table-wrapper">
              <div className="kr-table-header">
                <span className="kr-card-title">
                  <RiPulseLine size={16} style={{ color: "var(--admin-gold)" }} />
                  Seeded Campuses Nearest Unlock
                </span>
                <Link
                  href="/campuses"
                  className="kr-btn kr-btn-ghost kr-btn-sm"
                  style={{ marginLeft: "auto" }}
                >
                  View all campuses <RiArrowRightLine size={12} />
                </Link>
              </div>

              {!growth || growth.nearUnlock.length === 0 ? (
                <EmptyState
                  icon={<RiGlobalLine size={36} />}
                  title="No seeded campuses awaiting unlock"
                  sub="Seeded campuses appear here as students verify and approach the unlock threshold."
                />
              ) : (
                <div className="kr-table-scroll">
                  <table className="kr-table">
                    <thead>
                      <tr>
                        <th>Campus</th>
                        <th>Location</th>
                        <th>Unlock Progress</th>
                        <th>Status</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {growth.nearUnlock.map((c) => {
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
                                  size={32}
                                />
                                <div>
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
                                    /{c.slug}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td style={{ fontSize: 12, color: "var(--admin-text-3)" }}>
                              {[c.city, c.countryCode].filter(Boolean).join(", ") || c.countryCode}
                            </td>
                            <td>
                              <div style={{ minWidth: 130 }}>
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    fontSize: 11,
                                    marginBottom: 4,
                                  }}
                                >
                                  <span className="font-mono" style={{ fontWeight: 600 }}>
                                    {c.memberCount} / {c.unlockThreshold}
                                  </span>
                                  <span style={{ color: "var(--admin-text-3)" }}>{pct}%</span>
                                </div>
                                <div
                                  style={{
                                    height: 6,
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
                                      borderRadius: 99,
                                    }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td>
                              <StatusBadge
                                label={c.status}
                                variant={
                                  c.status === "live"
                                    ? "success"
                                    : c.status === "seeded"
                                      ? "gold"
                                      : "warning"
                                }
                              />
                            </td>
                            <td style={{ textAlign: "right" }}>
                              <div
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                {staff && c.status === "seeded" && (
                                  <button
                                    type="button"
                                    className="kr-btn kr-btn-sm"
                                    onClick={() => void promoteCampusLive(c.id, c.name)}
                                  >
                                    Make Live
                                  </button>
                                )}
                                <Link
                                  href={`/campuses/${c.slug}`}
                                  className="kr-btn kr-btn-ghost kr-btn-sm"
                                >
                                  Inspect <RiArrowRightLine size={12} />
                                </Link>
                              </div>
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

          {/* Recent Audit Activity */}
          {staff && (
            <div className="kr-table-wrapper">
              <div className="kr-table-header">
                <span className="kr-card-title">
                  <RiFileList3Line size={16} style={{ color: "var(--admin-text-3)" }} />
                  Recent Audit Activity
                </span>
                <Link
                  href="/audit"
                  className="kr-btn kr-btn-ghost kr-btn-sm"
                  style={{ marginLeft: "auto" }}
                >
                  Full audit log <RiArrowRightLine size={12} />
                </Link>
              </div>
              {auditLogs.length === 0 ? (
                <EmptyState
                  icon={<RiFileList3Line size={34} />}
                  title="No audit events yet"
                  sub="Every admin and moderator mutation is permanently recorded here."
                />
              ) : (
                <div className="kr-table-scroll">
                  <table className="kr-table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>Target</th>
                        <th>Reason</th>
                        <th>Age</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td>
                            <span
                              className="font-mono"
                              style={{ fontSize: 12, fontWeight: 600, color: "var(--admin-text)" }}
                            >
                              {log.action}
                            </span>
                          </td>
                          <td>
                            <span
                              className="font-mono"
                              style={{ fontSize: 11, color: "var(--admin-text-3)" }}
                            >
                              {log.targetType}:{log.targetId.slice(0, 18)}
                            </span>
                          </td>
                          <td style={{ fontSize: 12 }}>{log.reason}</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <span
                              style={{
                                fontSize: 11,
                                color: "var(--admin-text-3)",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <RiTimeLine size={11} />
                              {timeAgo(log.at)}
                            </span>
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

        {/* Right Sidebar Column */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Quick Access */}
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">Quick Access</span>
            </div>
            <div
              className="kr-card-body"
              style={{ display: "flex", flexDirection: "column", gap: 4, padding: 10 }}
            >
              {[
                { label: "Campus Directory", href: "/campuses", icon: <RiGlobalLine size={14} /> },
                {
                  label: `Moderation Queue (${counts.openReports})`,
                  href: "/moderation",
                  icon: <RiFlagLine size={14} />,
                },
                {
                  label: `Verification Queue (${counts.pendingVerifications})`,
                  href: "/verifications",
                  icon: <RiCheckDoubleLine size={14} />,
                },
                {
                  label: `Domain Approvals (${counts.pendingDomains})`,
                  href: "/domains",
                  icon: <RiShieldLine size={14} />,
                },
                ...(dataEditor
                  ? [
                      {
                        label: `Fuzzy Import Queue (${counts.pendingFuzzy})`,
                        href: "/imports",
                        icon: <RiDatabase2Line size={14} />,
                      },
                    ]
                  : []),
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="kr-btn kr-btn-ghost"
                  style={{ justifyContent: "flex-start", height: 34 }}
                >
                  <span style={{ color: "var(--admin-text-3)" }}>{item.icon}</span>
                  <span>{item.label}</span>
                  <span style={{ marginLeft: "auto", color: "var(--admin-text-3)" }}>
                    <RiArrowRightLine size={12} />
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Active 9 PM Drops */}
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">
                <RiFlashlightLine size={15} style={{ color: "var(--admin-gold)" }} />
                Recent 9 PM Drops
              </span>
              <Link href="/drops" className="kr-btn kr-btn-ghost kr-btn-sm">
                Manage
              </Link>
            </div>
            <div
              className="kr-card-body"
              style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
            >
              {drops.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--admin-text-3)", margin: 0 }}>
                  No drops scheduled yet.
                </p>
              ) : (
                drops.map((d) => {
                  const now = Date.now();
                  const open = new Date(d.opensAt).getTime();
                  const close = new Date(d.closesAt).getTime();
                  const active = now >= open && now <= close;
                  return (
                    <div
                      key={d.id}
                      style={{
                        paddingBottom: 10,
                        borderBottom: "1px solid var(--admin-border-muted)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <StatusBadge
                          label={d.campusId ? "Campus" : "Global"}
                          variant={d.campusId ? "neutral" : "gold"}
                          dot={false}
                        />
                        <StatusBadge
                          label={active ? "Active" : now < open ? "Scheduled" : "Closed"}
                          variant={active ? "success" : now < open ? "info" : "neutral"}
                        />
                      </div>
                      <p
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: "var(--admin-text)",
                          margin: 0,
                          lineHeight: 1.4,
                        }}
                      >
                        {d.question}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Operator Context */}
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">Operator Session</span>
            </div>
            <div className="kr-card-body" style={{ padding: 14, fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ color: "var(--admin-text-3)" }}>Identity</span>
                <span className="font-mono" style={{ fontWeight: 600 }}>
                  {user?.handle ? `@${user.handle}` : user?.id.slice(0, 12)}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ color: "var(--admin-text-3)" }}>Role</span>
                <StatusBadge label={user?.role ?? "unknown"} variant="info" dot={false} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Scope</span>
                <span style={{ fontWeight: 600, color: "var(--admin-text)" }}>
                  {staff || user?.role === "data_editor"
                    ? "Global (All Campuses)"
                    : (user?.memberships[0]?.campusName ?? "Assigned Campus")}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
