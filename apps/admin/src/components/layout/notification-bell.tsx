"use client";

import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { RiCheckLine, RiNotification3Line } from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { timeAgo } from "@/lib/api";

const BADGE_COLORS: Record<string, { bg: string; color: string }> = {
  Report: { bg: "#FEF2F2", color: "#B91C1C" },
  Verify: { bg: "#EFF6FF", color: "#1D4ED8" },
  Domain: { bg: "#FEF3C7", color: "#B45309" },
  Legal: { bg: "#F5F3FF", color: "#6D28D9" },
};

const LS_KEY = "bbhub_admin_notif_last_seen";

export function NotificationBell() {
  const { counts, notifications, refreshQueues } = useAdmin();
  const [open, setOpen] = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const dropRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    try {
      setLastSeen(Number(localStorage.getItem(LS_KEY) ?? 0));
    } catch {
      setLastSeen(0);
    }
  }, []);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const unread = notifications.filter(
    (item) => new Date(item.timestamp).getTime() > lastSeen,
  ).length;

  function markAllRead() {
    const now = Date.now();
    setLastSeen(now);
    try {
      localStorage.setItem(LS_KEY, String(now));
    } catch {
      // ignore storage errors
    }
  }

  function handleOpen() {
    setOpen((v) => !v);
    if (!open) void refreshQueues();
  }

  function handleItemClick(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <div ref={dropRef} style={{ position: "relative" }}>
      <button
        type="button"
        onClick={handleOpen}
        aria-label={`Notifications${unread > 0 ? ` (${unread} new)` : ""}`}
        style={{
          width: 36,
          height: 36,
          borderRadius: "var(--r-btn)",
          background: open ? "var(--admin-surface-2)" : "transparent",
          border: "1px solid transparent",
          color: "var(--admin-text-2)",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: "all 0.15s ease",
          position: "relative",
          flexShrink: 0,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = "var(--admin-surface-2)";
        }}
        onMouseLeave={(e) => {
          if (!open) e.currentTarget.style.background = "transparent";
        }}
      >
        <RiNotification3Line size={18} />
        {unread > 0 && (
          <span
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              minWidth: 16,
              height: 16,
              padding: "0 3px",
              borderRadius: 99,
              background: "#EF4444",
              color: "#FFFFFF",
              fontSize: 9,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
              border: "2px solid var(--admin-surface)",
            }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: 360,
            maxWidth: "calc(100vw - 24px)",
            maxHeight: 480,
            background: "var(--admin-surface)",
            border: "1px solid var(--admin-border)",
            borderRadius: 12,
            boxShadow: "0 8px 30px rgba(0,0,0,0.12)",
            display: "flex",
            flexDirection: "column",
            zIndex: 1000,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 16px",
              borderBottom: "1px solid var(--admin-border)",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 14, color: "var(--admin-text)" }}>
                Queue Alerts
              </span>
              {counts.total > 0 && (
                <span
                  style={{
                    background: "#FEF3C7",
                    color: "#B45309",
                    fontSize: 10,
                    fontWeight: 700,
                    padding: "2px 6px",
                    borderRadius: 99,
                  }}
                >
                  {counts.total} pending
                </span>
              )}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  color: "var(--admin-text-3)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  padding: "4px 6px",
                  borderRadius: 6,
                }}
              >
                <RiCheckLine size={12} /> Mark all read
              </button>
            )}
          </div>

          <div
            style={{
              display: "flex",
              gap: 8,
              padding: "10px 16px",
              borderBottom: "1px solid var(--admin-border)",
              flexShrink: 0,
            }}
          >
            {[
              { label: "Reports", val: counts.openReports, href: "/moderation" },
              { label: "Verifies", val: counts.pendingVerifications, href: "/verifications" },
              { label: "Domains", val: counts.pendingDomains, href: "/domains" },
            ].map(({ label, val, href }) => (
              <button
                key={label}
                type="button"
                onClick={() => handleItemClick(href)}
                style={{
                  flex: 1,
                  padding: "6px 0",
                  borderRadius: 8,
                  background: "var(--admin-surface-2)",
                  border: "1px solid var(--admin-border)",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--admin-text)" }}>
                  {val}
                </div>
                <div style={{ fontSize: 10, color: "var(--admin-text-3)" }}>{label}</div>
              </button>
            ))}
          </div>

          <div style={{ overflowY: "auto", flex: 1 }}>
            {notifications.length === 0 ? (
              <div
                style={{
                  padding: "32px 16px",
                  textAlign: "center",
                  color: "var(--admin-text-3)",
                  fontSize: 13,
                }}
              >
                All moderation & verification queues are clear
              </div>
            ) : (
              notifications.map((item) => {
                const badgeStyle = BADGE_COLORS[item.badge] ?? {
                  bg: "#F3F4F6",
                  color: "#374151",
                };
                const isNew = new Date(item.timestamp).getTime() > lastSeen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item.href)}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                      width: "100%",
                      padding: "12px 16px",
                      background: isNew ? "rgba(239,246,255,0.45)" : "transparent",
                      border: "none",
                      borderBottom: "1px solid var(--admin-border)",
                      cursor: "pointer",
                      textAlign: "left",
                      transition: "background 0.1s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "var(--admin-surface-2)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = isNew
                        ? "rgba(239,246,255,0.45)"
                        : "transparent";
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background: badgeStyle.bg,
                            color: badgeStyle.color,
                            flexShrink: 0,
                          }}
                        >
                          {item.badge}
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: "var(--admin-text)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                          }}
                        >
                          {item.title}
                        </span>
                        {isNew && (
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: "50%",
                              background: "#3B82F6",
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          color: "var(--admin-text-3)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.body}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 10,
                        color: "var(--admin-text-3)",
                        flexShrink: 0,
                        paddingTop: 2,
                      }}
                    >
                      {timeAgo(item.timestamp)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
