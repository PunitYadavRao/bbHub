"use client";

import { usePathname } from "next/navigation";
import React, { useState } from "react";
import { RiArrowRightSLine, RiFileEditLine, RiMenu2Line, RiSearchLine } from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { CommandPalette } from "@/components/command-palette";
import { useToast } from "@/components/toast";
import { Modal } from "@/components/ui";
import { useMobileShell } from "./mobile-shell";
import { NotificationBell } from "./notification-bell";

const ROUTE_META: Record<string, { label: string; section?: string }> = {
  "/": { label: "Dashboard", section: "Overview" },
  "/campuses": { label: "Campuses", section: "Campus & Identity" },
  "/domains": { label: "Domains", section: "Campus & Identity" },
  "/verifications": { label: "Verification Queue", section: "Campus & Identity" },
  "/users": { label: "Users & Roles", section: "Campus & Identity" },
  "/moderation": { label: "Moderation Queue", section: "Trust & Safety" },
  "/legal": { label: "Legal Author Reveal", section: "Trust & Safety" },
  "/audit": { label: "Audit Log", section: "Trust & Safety" },
  "/drops": { label: "9 PM Drops", section: "Platform & Data" },
  "/imports": { label: "Dataset Imports", section: "Platform & Data" },
  "/settings": { label: "Settings" },
};

function getRouteMeta(path: string) {
  if (ROUTE_META[path]) return ROUTE_META[path];
  if (path.startsWith("/moderation/")) {
    return { label: "Review item", section: "Moderation Queue" };
  }
  if (path.startsWith("/campuses/")) {
    return { label: decodeURIComponent(path.replace("/campuses/", "")), section: "Campuses" };
  }
  for (const [key, meta] of Object.entries(ROUTE_META)) {
    if (key !== "/" && path.startsWith(key)) return meta;
  }
  return { label: "Admin" };
}

export function Topbar() {
  const pathname = usePathname();
  const meta = getRouteMeta(pathname);
  const { toggle } = useMobileShell();
  const { user, auditReason, setAuditReason } = useAdmin();
  const toast = useToast();

  const [reasonModalOpen, setReasonModalOpen] = useState(false);
  const [draftReason, setDraftReason] = useState(auditReason);

  return (
    <>
      <CommandPalette />
      <header className="kr-topbar">
        {/* Left: Hamburger (mobile) + Branding + Breadcrumb */}
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <button
            type="button"
            className="topbar-hamburger"
            onClick={toggle}
            aria-label="Toggle navigation"
          >
            <RiMenu2Line size={18} />
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 16, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <img
                src="/icon.svg"
                alt="BBHub"
                style={{ width: 22, height: 22, objectFit: "contain" }}
              />
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--admin-text)",
                }}
              >
                admin.bbhub.app
              </span>
            </div>

            <div
              style={{
                width: 1,
                height: 16,
                background: "var(--admin-border)",
                flexShrink: 0,
              }}
            />

            <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
              {meta.section && (
                <>
                  <span>{meta.section}</span>
                  <RiArrowRightSLine size={14} className="topbar-sep" />
                </>
              )}
              <span className="topbar-current">{meta.label}</span>
            </nav>
          </div>
        </div>

        {/* Center: Command Search */}
        <div
          className="topbar-search-center"
          style={{
            flex: 1,
            display: "flex",
            justifyContent: "center",
            padding: "0 28px",
          }}
        >
          <button
            type="button"
            className="topbar-search-btn"
            onClick={() => {
              window.dispatchEvent(
                new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
              );
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <RiSearchLine size={15} />
              <span>Search Command Center…</span>
            </div>
            <kbd
              style={{
                fontSize: 10,
                background: "var(--admin-surface)",
                border: "1px solid var(--admin-border)",
                borderRadius: 4,
                padding: "2px 6px",
                fontFamily: "inherit",
                color: "var(--admin-text-3)",
              }}
            >
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Right Actions */}
        <div className="topbar-actions">
          <button
            type="button"
            onClick={() => {
              setDraftReason(auditReason);
              setReasonModalOpen(true);
            }}
            className="kr-btn kr-btn-sm"
            title={`Active audit reason: ${auditReason}`}
            style={{ maxWidth: 220 }}
          >
            <RiFileEditLine size={13} style={{ color: "var(--admin-text-3)", flexShrink: 0 }} />
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                fontSize: 12,
              }}
            >
              Audit: {auditReason}
            </span>
          </button>

          {user && (
            <span
              className="kr-badge neutral hidden sm:inline-flex"
              title={`Signed in as ${user.handle ? `@${user.handle}` : user.id}`}
            >
              <span className="kr-badge-dot" style={{ color: "var(--admin-success)" }} />
              {user.role}
            </span>
          )}

          <NotificationBell />
        </div>
      </header>

      <Modal
        open={reasonModalOpen}
        onClose={() => setReasonModalOpen(false)}
        title="Default Audit Reason"
        subtitle="Attached to quick admin actions and written to audit_log"
        footer={
          <>
            <button type="button" className="kr-btn" onClick={() => setReasonModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="kr-btn kr-btn-primary"
              disabled={draftReason.trim().length < 3}
              onClick={() => {
                setAuditReason(draftReason.trim());
                setReasonModalOpen(false);
                toast.success("Default audit reason updated");
              }}
            >
              Save Reason
            </button>
          </>
        }
      >
        <label
          style={{
            display: "block",
            fontSize: 11,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: "var(--admin-text-3)",
            marginBottom: 6,
          }}
        >
          Reason Text (minimum 3 characters)
        </label>
        <input
          type="text"
          value={draftReason}
          onChange={(e) => setDraftReason(e.target.value)}
          className="kr-input"
          placeholder="e.g. Routine moderation and campus operations review"
        />
      </Modal>
    </>
  );
}
