import { ADMIN_ACCESS, hasAdminRole } from "@bbhub/config";
import type { CampusDetail, CampusSummary, MeProfile } from "@bbhub/contracts";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export class AdminApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function adminApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new AdminApiError(body.error ?? `Request failed (${res.status})`, res.status, body.code);
  }
  return (await res.json()) as T;
}

export type AdminUser = NonNullable<MeProfile["user"]>;

export interface GrowthData {
  summary: {
    totalCampuses: number;
    liveCampuses: number;
    seededCampuses: number;
    totalMembers: number;
  };
  nearUnlock: CampusSummary[];
}

export interface AdminDomainRow {
  domain: string;
  campusId: string;
  campusName: string;
  kind: "student" | "staff" | "alumni";
  status: "active" | "pending" | "blocked";
  source: string;
  otpVerifiedCount: number;
}

export interface AdminVerificationRow {
  id: string;
  campusId: string;
  campusName: string;
  method: "id_card" | "vouch" | "domain_proposal";
  proposedDomain: string | null;
  evidenceKey: string | null;
  vouchApprovals: string[];
  note: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface AdminReportRow {
  id: string;
  campusId: string;
  campusName: string;
  targetType: "post" | "comment";
  targetId: string;
  reason: string;
  detail: string | null;
  weight: number;
  status: "open" | "upheld" | "dismissed";
  createdAt: string;
}

export interface AuthorHistoryResponse {
  authorRef: string | null;
  posts: Array<{
    id: string;
    title: string | null;
    body: string;
    status: string;
    createdAt: string;
  }>;
  comments: Array<{
    id: string;
    body: string;
    status: string;
    createdAt: string;
  }>;
}

export interface LookedUpUser {
  id: string;
  handle: string | null;
  role: string;
  status: string;
  trustLevel: number;
  karma: number;
  createdAt: string;
}

export interface AdminDropRow {
  id: string;
  campusId: string | null;
  question: string;
  opensAt: string;
  closesAt: string;
  crownCommentId: string | null;
  crownPostId: string | null;
  createdAt: string;
}

export interface FuzzyQueueItem {
  id: string;
  stagingId: string;
  rawName: string;
  countryCode: string;
  city: string | null;
  domains: string[];
  candidateCampusId: string | null;
  similarity: number;
  status: "pending" | "merged" | "created_new" | "rejected";
}

export interface ImportRunRow {
  id: string;
  source: string;
  mode: string;
  rawArchiveKey: string | null;
  summary: { newCount: number; changedCount: number; conflictCount: number };
  actorId: string;
  createdAt: string;
}

export interface LegalRevealRow {
  id: string;
  targetType: "post" | "comment";
  targetId: string;
  requestedBy: string;
  approvedBy: string | null;
  legalReference: string;
  reason: string;
  status: "pending_second_admin" | "approved" | "rejected";
  createdAt: string;
  decidedAt: string | null;
}

export interface AuditLogRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  reason: string;
  ipHash: string | null;
  at: string;
}

export type { CampusDetail, CampusSummary, MeProfile };

export const ADMIN_ROLES = new Set<string>(ADMIN_ACCESS.panel);

/**
 * Whether to show the dashboard. This is only UI: every /admin API route checks the role and
 * status again on the server, so a non-admin who forces the page open gets no data.
 */
export function canOpenAdminPanel(user: { role: string; status: string } | null): boolean {
  return Boolean(user && user.status === "active" && hasAdminRole(user.role, "panel"));
}

export function isStaffRole(role?: string | null): boolean {
  return hasAdminRole(role ?? "", "staff");
}

export function isModeratorRole(role?: string | null): boolean {
  return hasAdminRole(role ?? "", "moderation");
}

export function isDataEditorOrStaff(role?: string | null): boolean {
  return role === "super_admin" || role === "staff" || role === "data_editor";
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
