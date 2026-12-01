"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ADMIN_ROLES,
  type AdminDomainRow,
  type AdminReportRow,
  type AdminUser,
  type AdminVerificationRow,
  type FuzzyQueueItem,
  type LegalRevealRow,
  type MeProfile,
  adminApi,
  isDataEditorOrStaff,
} from "@/lib/api";

export interface QueueCounts {
  pendingDomains: number;
  pendingVerifications: number;
  openReports: number;
  pendingFuzzy: number;
  pendingLegal: number;
  total: number;
}

export interface NotificationFeedItem {
  id: string;
  category: "verification" | "report" | "domain" | "import" | "legal";
  badge: string;
  title: string;
  body: string;
  href: string;
  timestamp: string;
}

interface AdminContextValue {
  loading: boolean;
  user: AdminUser | null;
  hasAdminAccess: boolean;
  authError: string | null;
  auditReason: string;
  setAuditReason: (reason: string) => void;
  counts: QueueCounts;
  notifications: NotificationFeedItem[];
  refreshSession: () => Promise<void>;
  refreshQueues: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AUDIT_REASON_KEY = "bbhub_admin_audit_reason";
const DEFAULT_REASON = "Routine moderation and campus operations review";

const EMPTY_COUNTS: QueueCounts = {
  pendingDomains: 0,
  pendingVerifications: 0,
  openReports: 0,
  pendingFuzzy: 0,
  pendingLegal: 0,
  total: 0,
};

const AdminContext = createContext<AdminContextValue | undefined>(undefined);

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [auditReason, setAuditReasonState] = useState(DEFAULT_REASON);
  const [counts, setCounts] = useState<QueueCounts>(EMPTY_COUNTS);
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(AUDIT_REASON_KEY);
      if (saved && saved.trim().length >= 3) {
        setAuditReasonState(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setAuditReason = useCallback((next: string) => {
    setAuditReasonState(next);
    try {
      localStorage.setItem(AUDIT_REASON_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const hasAdminAccess = Boolean(user && ADMIN_ROLES.has(user.role));

  const refreshQueues = useCallback(async () => {
    if (!user || !ADMIN_ROLES.has(user.role)) return;

    const canSeeImports = isDataEditorOrStaff(user.role);
    const isSuperAdmin = user.role === "super_admin";

    const [domainsRes, verifRes, reportsRes, fuzzyRes, legalRes] = await Promise.allSettled([
      adminApi<{ domains: AdminDomainRow[] }>("/admin/domains"),
      adminApi<{ requests: AdminVerificationRow[] }>("/admin/verifications"),
      adminApi<{ reports: AdminReportRow[] }>("/admin/reports"),
      canSeeImports
        ? adminApi<{ queue: FuzzyQueueItem[] }>("/admin/imports/fuzzy")
        : Promise.resolve({ queue: [] as FuzzyQueueItem[] }),
      isSuperAdmin
        ? adminApi<{ requests: LegalRevealRow[] }>("/admin/legal-reveal")
        : Promise.resolve({ requests: [] as LegalRevealRow[] }),
    ]);

    const domains = domainsRes.status === "fulfilled" ? domainsRes.value.domains : [];
    const verifs = verifRes.status === "fulfilled" ? verifRes.value.requests : [];
    const reports = reportsRes.status === "fulfilled" ? reportsRes.value.reports : [];
    const fuzzy = fuzzyRes.status === "fulfilled" ? fuzzyRes.value.queue : [];
    const legals = legalRes.status === "fulfilled" ? legalRes.value.requests : [];

    const pendingDomains = domains.filter((d) => d.status === "pending").length;
    const pendingVerifications = verifs.filter((v) => v.status === "pending").length;
    const openReports = reports.filter((r) => r.status === "open").length;
    const pendingFuzzy = fuzzy.filter((f) => f.status === "pending").length;
    const pendingLegal = legals.filter((l) => l.status === "pending_second_admin").length;

    setCounts({
      pendingDomains,
      pendingVerifications,
      openReports,
      pendingFuzzy,
      pendingLegal,
      total: pendingDomains + pendingVerifications + openReports + pendingFuzzy + pendingLegal,
    });

    const items: NotificationFeedItem[] = [];

    for (const r of reports.filter((x) => x.status === "open").slice(0, 5)) {
      items.push({
        id: `rep-${r.id}`,
        category: "report",
        badge: "Report",
        title: `${r.campusName} · ${r.targetType}`,
        body: `${r.reason} (weight ${r.weight})${r.detail ? ` — ${r.detail}` : ""}`,
        href: "/moderation",
        timestamp: r.createdAt,
      });
    }

    for (const v of verifs.filter((x) => x.status === "pending").slice(0, 5)) {
      items.push({
        id: `ver-${v.id}`,
        category: "verification",
        badge: "Verify",
        title: `${v.campusName} · ${v.method.replace("_", " ")}`,
        body: v.proposedDomain ?? v.note ?? "Pending reviewer decision",
        href: "/verifications",
        timestamp: v.createdAt,
      });
    }

    for (const d of domains.filter((x) => x.status === "pending").slice(0, 4)) {
      items.push({
        id: `dom-${d.domain}`,
        category: "domain",
        badge: "Domain",
        title: d.domain,
        body: `${d.campusName} · ${d.otpVerifiedCount} OTPs verified`,
        href: "/domains",
        timestamp: new Date().toISOString(),
      });
    }

    for (const l of legals.filter((x) => x.status === "pending_second_admin").slice(0, 3)) {
      items.push({
        id: `leg-${l.id}`,
        category: "legal",
        badge: "Legal",
        title: `Warrant ${l.legalReference}`,
        body: `Awaiting 2nd super_admin approval for ${l.targetType}`,
        href: "/legal",
        timestamp: l.createdAt,
      });
    }

    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    setNotifications(items.slice(0, 14));
  }, [user]);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const state = await adminApi<MeProfile>("/me/state");
      setUser(state.user);
    } catch (err) {
      setUser(null);
      setAuthError(err instanceof Error ? err.message : "Could not reach API server");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    if (!hasAdminAccess) return;
    void refreshQueues();
    const id = setInterval(() => {
      void refreshQueues();
    }, 30_000);
    return () => clearInterval(id);
  }, [hasAdminAccess, refreshQueues]);

  const signOut = useCallback(async () => {
    try {
      await adminApi("/auth/logout", { method: "POST" });
    } catch {
      // ignore logout error
    }
    setUser(null);
    setCounts(EMPTY_COUNTS);
    setNotifications([]);
  }, []);

  return (
    <AdminContext.Provider
      value={{
        loading,
        user,
        hasAdminAccess,
        authError,
        auditReason,
        setAuditReason,
        counts,
        notifications,
        refreshSession,
        refreshQueues,
        signOut,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used within AdminProvider");
  return ctx;
}
