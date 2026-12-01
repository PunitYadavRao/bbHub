"use client";

import { TRUST_LEVELS, USER_ROLES, USER_STATUSES } from "@bbhub/config";
import React, { useState } from "react";
import {
  RiGroupLine,
  RiLock2Line,
  RiSaveLine,
  RiSearchLine,
  RiShieldCheckLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge } from "@/components/ui";
import { type LookedUpUser, adminApi, formatDateTime, isStaffRole } from "@/lib/api";

export default function UsersPage() {
  const { user, auditReason } = useAdmin();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [lookedUp, setLookedUp] = useState<LookedUpUser | null>(null);
  const [searchedOnce, setSearchedOnce] = useState(false);

  const [role, setRole] = useState("user");
  const [status, setStatus] = useState("active");
  const [trustLevel, setTrustLevel] = useState(0);
  const [reason, setReason] = useState(auditReason);
  const [saving, setSaving] = useState(false);

  const staff = isStaffRole(user?.role);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchedOnce(true);
    try {
      const res = await adminApi<{ user: LookedUpUser | null }>(
        `/admin/users/lookup?q=${encodeURIComponent(query.trim())}`,
      );
      setLookedUp(res.user);
      if (res.user) {
        setRole(res.user.role);
        setStatus(res.user.status);
        setTrustLevel(res.user.trustLevel);
        setReason(auditReason);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "User lookup failed");
    } finally {
      setSearching(false);
    }
  }

  async function saveChanges(e: React.FormEvent) {
    e.preventDefault();
    if (!lookedUp) return;
    setSaving(true);
    try {
      await adminApi(`/admin/users/${lookedUp.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          role,
          status,
          trustLevel: Number(trustLevel),
          reason: reason.trim(),
        }),
      });
      setLookedUp({ ...lookedUp, role, status, trustLevel: Number(trustLevel) });
      toast.success("User role, status & trust level updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update user");
    } finally {
      setSaving(false);
    }
  }

  if (!staff) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiLock2Line size={38} />}
          title="Staff Access Required"
          sub="User lookup and role assignment are restricted to staff and super_admin accounts."
        />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Users & Roles</h1>
          <p className="page-sub">
            Lookup by @handle or exact email · Plaintext emails are never stored; lookup hashes via
            HMAC-SHA256 in memory
          </p>
        </div>
      </div>

      {/* Lookup Card */}
      <div className="kr-card" style={{ marginBottom: 20 }}>
        <div className="kr-card-header">
          <span className="kr-card-title">
            <RiSearchLine size={16} /> Lookup Account
          </span>
        </div>
        <div className="kr-card-body">
          <form
            onSubmit={handleLookup}
            style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}
          >
            <div className="kr-input-with-icon" style={{ flex: 1, minWidth: 240 }}>
              <RiSearchLine size={14} className="kr-input-icon" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="@handle or exact student@college.edu.in"
                className="kr-input"
              />
            </div>
            <button type="submit" className="kr-btn kr-btn-primary" disabled={searching}>
              {searching ? "Searching…" : "Lookup User"}
            </button>
          </form>
        </div>
      </div>

      {/* Result */}
      {!lookedUp ? (
        <div className="kr-card">
          <EmptyState
            icon={<RiGroupLine size={38} />}
            title={searchedOnce ? "No matching user found" : "Search for a user"}
            sub={
              searchedOnce
                ? "Verify the exact @handle or full college email address."
                : "Enter a @handle (like @bbhub_staff or @cosmic_chai_24) or exact email to inspect and update permissions."
            }
          />
        </div>
      ) : (
        <div className="kr-grid-split">
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">
                <RiShieldCheckLine size={16} /> Permissions & Moderation Controls
              </span>
              <StatusBadge
                label={lookedUp.status}
                variant={
                  lookedUp.status === "active"
                    ? "success"
                    : lookedUp.status === "limited"
                      ? "warning"
                      : "error"
                }
              />
            </div>

            <form
              onSubmit={saveChanges}
              className="kr-card-body"
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: 12,
                }}
              >
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 6,
                    }}
                  >
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="kr-select"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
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
                      color: "var(--admin-text-3)",
                      marginBottom: 6,
                    }}
                  >
                    Account Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="kr-select"
                  >
                    {USER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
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
                      color: "var(--admin-text-3)",
                      marginBottom: 6,
                    }}
                  >
                    Trust Level (0–3)
                  </label>
                  <select
                    value={trustLevel}
                    onChange={(e) => setTrustLevel(Number(e.target.value))}
                    className="kr-select"
                  >
                    {([0, 1, 2, 3] as const).map((lvl) => (
                      <option key={lvl} value={lvl}>
                        TL{lvl} · {TRUST_LEVELS[lvl].postsPerDay} posts/day
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--admin-text-3)",
                    marginBottom: 6,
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

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="kr-btn kr-btn-primary"
                  disabled={saving || reason.trim().length < 3}
                >
                  <RiSaveLine size={14} />
                  {saving ? "Saving…" : "Save User Changes"}
                </button>
              </div>
            </form>
          </div>

          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">Account Summary</span>
            </div>
            <div
              className="kr-card-body"
              style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ color: "var(--admin-text-3)" }}>User ID</span>
                <span className="font-mono" style={{ fontWeight: 600, wordBreak: "break-all" }}>
                  {lookedUp.id}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Handle</span>
                <span className="font-mono" style={{ fontWeight: 600 }}>
                  {lookedUp.handle ? `@${lookedUp.handle}` : "Alias-only"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Karma</span>
                <span className="font-mono" style={{ fontWeight: 700 }}>
                  {lookedUp.karma}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Created</span>
                <span>{formatDateTime(lookedUp.createdAt)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
