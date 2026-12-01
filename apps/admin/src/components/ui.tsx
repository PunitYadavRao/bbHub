"use client";

import React, { useEffect, useState } from "react";
import { RiCloseLine } from "react-icons/ri";

export type StatVariant = "default" | "success" | "warning" | "error" | "gold";

export function Sparkline({ color, trend }: { color: string; trend: "up" | "down" | "flat" }) {
  const points =
    trend === "up"
      ? "0,20 10,15 20,18 30,5 40,0"
      : trend === "down"
        ? "0,0 10,10 20,8 30,18 40,20"
        : "0,10 10,12 20,10 30,11 40,10";
  return (
    <svg width="40" height="20" style={{ overflow: "visible", opacity: 0.55 }} aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  variant = "default",
  trend,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  variant?: StatVariant;
  trend?: "up" | "down" | "flat";
}) {
  const palette: Record<StatVariant, { text: string; bg: string; iconColor: string }> = {
    default: {
      text: "var(--admin-text)",
      bg: "var(--admin-surface-2)",
      iconColor: "var(--admin-text-3)",
    },
    success: {
      text: "var(--admin-success)",
      bg: "var(--admin-success-dim)",
      iconColor: "var(--admin-success)",
    },
    warning: {
      text: "var(--admin-warning)",
      bg: "var(--admin-warning-dim)",
      iconColor: "var(--admin-warning)",
    },
    error: {
      text: "var(--admin-error)",
      bg: "var(--admin-error-dim)",
      iconColor: "var(--admin-error)",
    },
    gold: {
      text: "var(--admin-gold)",
      bg: "var(--admin-gold-dim)",
      iconColor: "var(--admin-gold)",
    },
  };
  const v = palette[variant];

  return (
    <div
      className="kr-card transition-shadow hover:shadow-sm"
      style={{
        padding: 20,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <p
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--admin-text-3)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            margin: 0,
          }}
        >
          {label}
        </p>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: v.bg,
            color: v.iconColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
        <div>
          <p
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: v.text,
              letterSpacing: "-0.02em",
              fontFeatureSettings: "'tnum' 1",
              lineHeight: 1,
              margin: 0,
            }}
          >
            {value}
          </p>
          {sub && (
            <p
              style={{
                fontSize: 12,
                color: "var(--admin-text-3)",
                marginTop: 6,
                marginBottom: 0,
                fontWeight: 500,
              }}
            >
              {sub}
            </p>
          )}
        </div>
        {trend && <Sparkline color={v.iconColor} trend={trend} />}
      </div>
    </div>
  );
}

export type BadgeVariant = "success" | "warning" | "error" | "gold" | "info" | "neutral";

export function StatusBadge({
  label,
  variant = "neutral",
  dot = true,
}: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
}) {
  return (
    <span className={`kr-badge ${variant}`}>
      {dot && <span className="kr-badge-dot" />}
      {label}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  sub,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  sub: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="kr-empty">
      <div className="kr-empty-icon">{icon}</div>
      <p className="kr-empty-title" style={{ margin: 0 }}>
        {title}
      </p>
      <p className="kr-empty-sub">{sub}</p>
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="kr-modal-backdrop" onClick={onClose}>
      <div
        className="kr-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="kr-card-header">
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--admin-text)" }}>
              {title}
            </h3>
            {subtitle && (
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--admin-text-3)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="kr-btn kr-btn-ghost kr-btn-icon"
            aria-label="Close modal"
          >
            <RiCloseLine size={18} />
          </button>
        </div>
        <div className="kr-card-body" style={{ overflowY: "auto" }}>
          {children}
        </div>
        {footer && (
          <div
            style={{
              padding: "12px 20px",
              borderTop: "1px solid var(--admin-border-muted)",
              background: "var(--admin-bg)",
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditActionModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  confirmVariant = "primary",
  defaultReason,
  busy = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: "primary" | "danger";
  defaultReason: string;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [reason, setReason] = useState(defaultReason);

  useEffect(() => {
    if (open) setReason(defaultReason);
  }, [open, defaultReason]);

  const valid = reason.trim().length >= 3;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="Written permanently to append-only audit_log"
      footer={
        <>
          <button type="button" className="kr-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`kr-btn ${confirmVariant === "danger" ? "kr-btn-danger" : "kr-btn-primary"}`}
            disabled={!valid || busy}
            onClick={() => void onConfirm(reason.trim())}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ fontSize: 13, color: "var(--admin-text-2)", marginTop: 0, marginBottom: 14 }}>
        {description}
      </p>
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
        Audit Reason (min 3 characters)
      </label>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Explain why this admin action is being taken..."
        className="kr-input"
      />
    </Modal>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="kr-table-wrapper">
      <div className="kr-table-header">
        <div
          className="animate-pulse"
          style={{ width: 220, height: 34, borderRadius: 8, background: "var(--admin-surface-2)" }}
        />
      </div>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="animate-pulse"
            style={{
              height: 40,
              borderRadius: 8,
              background: "var(--admin-surface-2)",
            }}
          />
        ))}
      </div>
    </div>
  );
}
