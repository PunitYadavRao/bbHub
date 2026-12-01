"use client";

import React, { useEffect, useState } from "react";
import {
  RiCheckDoubleLine,
  RiFileEditLine,
  RiPulseLine,
  RiSaveLine,
  RiShieldUserLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { StatusBadge } from "@/components/ui";
import { API_BASE, adminApi } from "@/lib/api";

const ROLE_MATRIX = [
  {
    role: "super_admin",
    scope: "Global",
    capabilities:
      "Full access including two-admin Legal Author Reveal, user role promotion, campus merges, and dataset imports.",
  },
  {
    role: "staff",
    scope: "Global",
    capabilities:
      "Manage all campuses, status promotions, domains, verifications, moderation, user lookup, drops, imports, and audit log.",
  },
  {
    role: "data_editor",
    scope: "Global",
    capabilities:
      "Run OpenAlex/ROR/Hipo/AISHE dataset imports, review fuzzy matches, merge duplicate campuses, and approve domains.",
  },
  {
    role: "campus_mod",
    scope: "Single Assigned Campus",
    capabilities:
      "Review campus reports & opaque author history, moderate campus posts, approve ID/vouch requests, toggle modules, and schedule campus drops.",
  },
];

export default function SettingsPage() {
  const { user, auditReason, setAuditReason } = useAdmin();
  const toast = useToast();

  const [reasonDraft, setReasonDraft] = useState(auditReason);
  const [health, setHealth] = useState<{ ok: boolean; timestamp?: string } | null>(null);

  useEffect(() => {
    setReasonDraft(auditReason);
  }, [auditReason]);

  useEffect(() => {
    adminApi<{ ok: boolean; timestamp: string }>("/health")
      .then((res) => setHealth(res))
      .catch(() => setHealth({ ok: false }));
  }, []);

  function saveReason(e: React.FormEvent) {
    e.preventDefault();
    if (reasonDraft.trim().length < 3) return;
    setAuditReason(reasonDraft.trim());
    toast.success("Default audit reason saved");
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Console Settings</h1>
          <p className="page-sub">
            Configure operator audit defaults, inspect API health, and review role boundaries
          </p>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 20,
          marginBottom: 24,
        }}
      >
        {/* Operator Profile */}
        <div className="kr-card">
          <div className="kr-card-header">
            <span className="kr-card-title">
              <RiShieldUserLine size={16} /> Operator Account
            </span>
            <StatusBadge label={user?.role ?? "unknown"} variant="info" />
          </div>
          <div
            className="kr-card-body"
            style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "var(--admin-text-3)" }}>Handle</span>
              <span className="font-mono" style={{ fontWeight: 600 }}>
                {user?.handle ? `@${user.handle}` : "Alias-only"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "var(--admin-text-3)" }}>User ID</span>
              <span className="font-mono" style={{ fontSize: 11 }}>
                {user?.id}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "var(--admin-text-3)" }}>Trust & Karma</span>
              <span className="font-mono">
                TL{user?.trustLevel ?? 0} · {user?.karma ?? 0} karma
              </span>
            </div>
          </div>
        </div>

        {/* Default Audit Reason */}
        <div className="kr-card">
          <div className="kr-card-header">
            <span className="kr-card-title">
              <RiFileEditLine size={16} /> Default Audit Reason
            </span>
          </div>
          <form
            onSubmit={saveReason}
            className="kr-card-body"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <p style={{ margin: 0, fontSize: 12, color: "var(--admin-text-3)" }}>
              Used as the pre-filled audit log reason on quick actions across the console.
            </p>
            <input
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              className="kr-input"
              required
              minLength={3}
            />
            <button
              type="submit"
              className="kr-btn kr-btn-primary"
              disabled={reasonDraft.trim().length < 3}
              style={{ alignSelf: "flex-start" }}
            >
              <RiSaveLine size={14} /> Save Default Reason
            </button>
          </form>
        </div>

        {/* API Connectivity */}
        <div className="kr-card">
          <div className="kr-card-header">
            <span className="kr-card-title">
              <RiPulseLine size={16} /> API & Zero Trust Status
            </span>
            <StatusBadge
              label={health?.ok ? "Healthy" : health === null ? "Checking" : "Unreachable"}
              variant={health?.ok ? "success" : health === null ? "neutral" : "error"}
            />
          </div>
          <div
            className="kr-card-body"
            style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "var(--admin-text-3)" }}>API Origin</span>
              <span className="font-mono" style={{ fontSize: 12 }}>
                {API_BASE}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ color: "var(--admin-text-3)" }}>Last Health Check</span>
              <span className="font-mono" style={{ fontSize: 11 }}>
                {health?.timestamp ?? "—"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="kr-table-wrapper">
        <div className="kr-table-header">
          <span className="kr-card-title">
            <RiCheckDoubleLine size={16} /> Role-Based Access Control Matrix
          </span>
        </div>
        <div className="kr-table-scroll">
          <table className="kr-table">
            <thead>
              <tr>
                <th>Role</th>
                <th>Campus Scope</th>
                <th>Permitted Operations</th>
              </tr>
            </thead>
            <tbody>
              {ROLE_MATRIX.map((r) => (
                <tr key={r.role}>
                  <td>
                    <StatusBadge
                      label={r.role}
                      variant={r.role === user?.role ? "success" : "neutral"}
                      dot={r.role === user?.role}
                    />
                  </td>
                  <td style={{ fontWeight: 600 }}>{r.scope}</td>
                  <td style={{ fontSize: 12 }}>{r.capabilities}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
