"use client";

import { MODERATION_CONFIG, TRUST_LEVELS, USER_ROLES, USER_STATUSES } from "@bbhub/config";
import React, { useCallback, useEffect, useState } from "react";
import {
  RiGroupLine,
  RiLock2Line,
  RiSaveLine,
  RiSearchLine,
  RiShieldCheckLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { DataTablePagination } from "@/components/data-table-pagination";
import { useToast } from "@/components/toast";
import { AuditActionModal, EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import { UserActivityModal } from "@/components/user-activity-modal";
import {
  type AdminUserRow,
  type LookedUpUser,
  type RegisteredUsersResponse,
  adminApi,
  canSeeIdentity,
  formatDateTime,
  isStaffRole,
} from "@/lib/api";

type ListView = "sanctioned" | "team" | "registered";

function statusVariant(status: string) {
  return status === "active" ? "success" : status === "limited" ? "warning" : "error";
}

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
  const [banDays, setBanDays] = useState("7");

  const [view, setView] = useState<ListView>("sanctioned");
  const [page, setPage] = useState(1);
  const [list, setList] = useState<{
    total: number;
    pageSize: number;
    users: AdminUserRow[];
  } | null>(null);
  const [lifting, setLifting] = useState<AdminUserRow | null>(null);
  const [liftBusy, setLiftBusy] = useState(false);

  const [registered, setRegistered] = useState<RegisteredUsersResponse | null>(null);
  const [activityFor, setActivityFor] = useState<string | null>(null);
  const closeActivity = useCallback(() => setActivityFor(null), []);

  const staff = isStaffRole(user?.role);
  const superAdmin = canSeeIdentity(user?.role);

  // /users?activity=<id> (linked from a moderation item) opens that account's activity.
  useEffect(() => {
    if (!superAdmin) return;
    const id = new URLSearchParams(window.location.search).get("activity");
    if (id) setActivityFor(id);
  }, [superAdmin]);

  const loadList = useCallback(async () => {
    if (!staff) return;
    try {
      if (view === "registered") {
        setRegistered(await adminApi(`/admin/users/registered?page=${page}`));
        return;
      }
      setList(await adminApi(`/admin/users?view=${view}&page=${page}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load users");
    }
  }, [staff, view, page, toast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  function openUser(u: LookedUpUser) {
    setLookedUp(u);
    setRole(u.role);
    setStatus(u.status);
    setTrustLevel(u.trustLevel);
    setReason(auditReason);
    setBanDays("7");
    setSearchedOnce(true);
  }

  async function liftSanction(reasonText: string) {
    if (!lifting) return;
    setLiftBusy(true);
    try {
      await adminApi(`/admin/users/${lifting.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "active", reason: reasonText }),
      });
      toast.success("Sanction lifted");
      setLifting(null);
      await loadList();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't lift the sanction");
    } finally {
      setLiftBusy(false);
    }
  }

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
      if (res.user) openUser(res.user);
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
          ...(status === "banned" && (status !== lookedUp.status || banDays !== "keep")
            ? { banDays: banDays === "permanent" ? null : Number(banDays) }
            : {}),
          reason: reason.trim(),
        }),
      });
      setLookedUp({ ...lookedUp, role, status, trustLevel: Number(trustLevel) });
      toast.success("User role, status & trust level updated");
      await loadList();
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
            Lookup by @handle or exact email · Emails are stored encrypted and shown to super admins
            only; every view is written to the audit log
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

              {status === "banned" && (
                <div>
                  <label
                    htmlFor="ban-days"
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 6,
                    }}
                  >
                    Ban length
                  </label>
                  <select
                    id="ban-days"
                    value={banDays}
                    onChange={(e) => setBanDays(e.target.value)}
                    className="kr-select"
                  >
                    {lookedUp.status === "banned" && (
                      <option value="keep">
                        Keep current (
                        {lookedUp.bannedUntil
                          ? `until ${formatDateTime(lookedUp.bannedUntil)}`
                          : "permanent"}
                        )
                      </option>
                    )}
                    {MODERATION_CONFIG.banDurationsDays.map((d) => (
                      <option key={String(d)} value={d === null ? "permanent" : String(d)}>
                        {d === null ? "Permanent" : d === 1 ? "1 day" : `${d} days`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
              {lookedUp.status !== "active" && (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ color: "var(--admin-text-3)" }}>Sanction</span>
                  <span style={{ textAlign: "right" }}>
                    {lookedUp.status === "banned"
                      ? lookedUp.bannedUntil
                        ? `Banned until ${formatDateTime(lookedUp.bannedUntil)}`
                        : "Banned permanently"
                      : lookedUp.status}
                    {lookedUp.banReason && (
                      <span style={{ display: "block", color: "var(--admin-text-3)" }}>
                        {lookedUp.banReason}
                      </span>
                    )}
                  </span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Created</span>
                <span>{formatDateTime(lookedUp.createdAt)}</span>
              </div>
              {superAdmin && (
                <button
                  type="button"
                  className="kr-btn kr-btn-sm"
                  style={{ alignSelf: "flex-start", marginTop: 4 }}
                  onClick={() => setActivityFor(lookedUp.id)}
                >
                  Email, posts & reports
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="kr-table-wrapper" style={{ marginTop: 20 }}>
        <div className="kr-table-header">
          <div className="kr-tabs">
            {(
              [
                { key: "sanctioned", label: "Sanctioned" },
                { key: "team", label: "Admin team" },
                ...(superAdmin ? [{ key: "registered", label: "Registered emails" }] : []),
              ] as Array<{ key: ListView; label: string }>
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                className={`kr-tab${view === t.key ? " active" : ""}`}
                onClick={() => {
                  setView(t.key);
                  setPage(1);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
            {view === "registered"
              ? `${registered?.total ?? 0} accounts · ${registered?.emailsOnFile ?? 0} with email on file`
              : `${list?.total ?? 0} accounts`}
          </span>
        </div>
        {view === "registered" ? (
          !registered ? (
            <TableSkeleton rows={6} />
          ) : registered.users.length === 0 ? (
            <EmptyState
              icon={<RiGroupLine size={38} />}
              title="No accounts yet"
              sub="Everyone who signs in shows here."
            />
          ) : (
            <div className="kr-table-scroll">
              <table className="kr-table">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Account</th>
                    <th>Campus</th>
                    <th>Posts</th>
                    <th>Comments</th>
                    <th>Reports filed</th>
                    <th>Joined</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {registered.users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontSize: 12 }}>
                        {u.email ?? (
                          <span style={{ color: "var(--admin-text-3)" }}>
                            Not on file until next sign-in
                          </span>
                        )}
                      </td>
                      <td className="font-mono" style={{ fontSize: 12 }}>
                        {u.handle ? `@${u.handle}` : `${u.id.slice(0, 8)}…`}
                        {u.status !== "active" && (
                          <span style={{ marginLeft: 6 }}>
                            <StatusBadge label={u.status} variant={statusVariant(u.status)} />
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 12 }}>{u.campusName ?? "—"}</td>
                      <td style={{ fontSize: 12 }}>{u.postCount}</td>
                      <td style={{ fontSize: 12 }}>{u.commentCount}</td>
                      <td style={{ fontSize: 12 }}>{u.reportsFiled}</td>
                      <td style={{ fontSize: 12 }}>{formatDateTime(u.createdAt)}</td>
                      <td>
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="kr-btn kr-btn-sm"
                            onClick={() => setActivityFor(u.id)}
                          >
                            Activity
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : !list ? (
          <TableSkeleton rows={4} />
        ) : list.users.length === 0 ? (
          <EmptyState
            icon={<RiGroupLine size={38} />}
            title={view === "sanctioned" ? "No sanctioned accounts" : "No admin team yet"}
            sub={
              view === "sanctioned"
                ? "Banned, shadowbanned and limited accounts show here."
                : "Accounts with a role other than user show here."
            }
          />
        ) : (
          <div className="kr-table-scroll">
            <table className="kr-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Campus</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Until / reason</th>
                  <th>Changed</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.users.map((u) => (
                  <tr key={u.id}>
                    <td className="font-mono" style={{ fontSize: 12 }}>
                      {u.handle ? `@${u.handle}` : `${u.id.slice(0, 8)}…`}
                    </td>
                    <td style={{ fontSize: 12 }}>{u.campusName ?? "—"}</td>
                    <td style={{ fontSize: 12 }}>{u.role}</td>
                    <td>
                      <StatusBadge label={u.status} variant={statusVariant(u.status)} />
                    </td>
                    <td style={{ fontSize: 12, maxWidth: 260 }}>
                      {u.status === "banned" && (
                        <div>{u.bannedUntil ? formatDateTime(u.bannedUntil) : "Permanent"}</div>
                      )}
                      {u.banReason && (
                        <div style={{ color: "var(--admin-text-3)" }}>{u.banReason}</div>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>{formatDateTime(u.updatedAt)}</td>
                    <td>
                      <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="kr-btn kr-btn-sm"
                          onClick={() => openUser({ ...u, karma: 0 })}
                        >
                          Edit
                        </button>
                        {u.status !== "active" && (
                          <button
                            type="button"
                            className="kr-btn kr-btn-sm kr-btn-primary"
                            onClick={() => setLifting(u)}
                          >
                            Lift
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {view === "registered"
          ? registered &&
            registered.total > 0 && (
              <DataTablePagination
                page={page}
                pageSize={registered.pageSize}
                total={registered.total}
                onPageChange={setPage}
              />
            )
          : list &&
            list.total > 0 && (
              <DataTablePagination
                page={page}
                pageSize={list.pageSize}
                total={list.total}
                onPageChange={setPage}
              />
            )}
      </div>

      <AuditActionModal
        open={Boolean(lifting)}
        onClose={() => setLifting(null)}
        title="Lift sanction"
        description={`Sets ${lifting?.handle ? `@${lifting.handle}` : "this account"} back to active and clears the ban.`}
        confirmLabel="Lift"
        defaultReason={auditReason}
        busy={liftBusy}
        onConfirm={liftSanction}
      />

      <UserActivityModal userId={activityFor} onClose={closeActivity} />
    </div>
  );
}
