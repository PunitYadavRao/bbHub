"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useMemo, useState } from "react";
import {
  RiAddLine,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiCheckDoubleLine,
  RiCloseLine,
  RiDashboardLine,
  RiDatabase2Line,
  RiFileList3Line,
  RiFlagLine,
  RiFlashlightLine,
  RiGlobalLine,
  RiGroupLine,
  RiLock2Line,
  RiLogoutBoxLine,
  RiSearchLine,
  RiSettings3Line,
  RiShieldLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { isDataEditorOrStaff, isModeratorRole, isStaffRole } from "@/lib/api";
import { useMobileShell } from "./mobile-shell";

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  badgeCount?: number;
  badgeTone?: "error" | "warning" | "gold";
  visible?: boolean;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const QUICK_ACTIONS = [
  { label: "Schedule 9 PM Drop", href: "/drops?new=1" },
  { label: "Run Dataset Import", href: "/imports" },
  { label: "Lookup Student / Mod", href: "/users" },
  { label: "Review Reports", href: "/moderation" },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { mobileOpen, close } = useMobileShell();
  const { user, counts, signOut } = useAdmin();

  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const staff = isStaffRole(user?.role);
  const dataEditor = isDataEditorOrStaff(user?.role);
  const superAdmin = user?.role === "super_admin";

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        label: "Overview",
        items: [{ label: "Dashboard", href: "/", icon: <RiDashboardLine size={16} /> }],
      },
      {
        label: "Campus & Identity",
        items: [
          { label: "Campuses", href: "/campuses", icon: <RiGlobalLine size={16} /> },
          {
            label: "Domains",
            href: "/domains",
            icon: <RiShieldLine size={16} />,
            badgeCount: counts.pendingDomains,
            badgeTone: "warning",
          },
          {
            label: "Verification",
            href: "/verifications",
            icon: <RiCheckDoubleLine size={16} />,
            badgeCount: counts.pendingVerifications,
            badgeTone: "error",
          },
          {
            label: "Users & Roles",
            href: "/users",
            icon: <RiGroupLine size={16} />,
            visible: staff,
          },
        ],
      },
      {
        label: "Trust & Safety",
        items: [
          {
            label: "Moderation",
            href: "/moderation",
            icon: <RiFlagLine size={16} />,
            badgeCount: counts.openReports,
            badgeTone: "error",
          },
          {
            label: "Legal Reveal",
            href: "/legal",
            icon: <RiLock2Line size={16} />,
            badgeCount: counts.pendingLegal,
            badgeTone: "gold",
            visible: superAdmin,
          },
          {
            label: "Audit Log",
            href: "/audit",
            icon: <RiFileList3Line size={16} />,
            visible: staff || isModeratorRole(user?.role),
          },
        ],
      },
      {
        label: "Platform & Data",
        items: [
          { label: "9 PM Drops", href: "/drops", icon: <RiFlashlightLine size={16} /> },
          {
            label: "Dataset Imports",
            href: "/imports",
            icon: <RiDatabase2Line size={16} />,
            badgeCount: counts.pendingFuzzy,
            badgeTone: "warning",
            visible: dataEditor,
          },
        ],
      },
    ],
    [counts, staff, dataEditor, superAdmin],
  );

  const displayGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => item.visible !== false && (!q || item.label.toLowerCase().includes(q)),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, searchQuery]);

  function toggleGroup(label: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  }

  function openCommandPalette() {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleSignOut() {
    await signOut();
    close();
    router.push("/login");
  }

  return (
    <>
      {mobileOpen && <div className="sidebar-mobile-overlay" onClick={close} />}
      <aside className={`kr-sidebar${mobileOpen ? " mobile-open" : ""}`}>
        {/* Brand Header */}
        <div className="sidebar-brand">
          <Link
            href="/"
            onClick={close}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flex: 1,
              minWidth: 0,
              textDecoration: "none",
            }}
          >
            <div className="sidebar-logo">
              <img
                src="/icon.svg"
                alt="BBHub Logo"
                style={{ width: 26, height: 26, objectFit: "contain" }}
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  color: "var(--admin-text)",
                  lineHeight: 1.2,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                BBHub Global
              </div>
              <div
                style={{
                  fontSize: 9,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "var(--admin-text-3)",
                  fontWeight: 600,
                }}
              >
                Admin OS
              </div>
            </div>
          </Link>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={close}
              className="sidebar-mobile-close"
              title="Close menu"
              aria-label="Close navigation"
            >
              <RiCloseLine size={16} />
            </button>

            <div style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setQuickMenuOpen((o) => !o)}
                className="sidebar-new-btn"
                title="Quick actions"
                aria-label="Quick actions"
              >
                <RiAddLine size={15} />
              </button>
              {quickMenuOpen && (
                <>
                  <div
                    onClick={() => setQuickMenuOpen(false)}
                    style={{ position: "fixed", inset: 0, zIndex: 99 }}
                  />
                  <div className="sidebar-quick-menu">
                    {QUICK_ACTIONS.map((a) => (
                      <Link
                        key={a.href}
                        href={a.href}
                        onClick={() => {
                          setQuickMenuOpen(false);
                          close();
                        }}
                        className="sidebar-quick-item"
                      >
                        <RiAddLine size={13} style={{ color: "var(--admin-text-3)" }} />
                        {a.label}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Sidebar Search & Cmd+K */}
        <div className="sidebar-search-wrap">
          <RiSearchLine size={13} className="sidebar-search-icon" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter nav..."
            className="sidebar-search-input"
            aria-label="Filter navigation"
          />
          <button
            type="button"
            onClick={openCommandPalette}
            className="sidebar-cmd-badge"
            title="Open Command Palette (⌘K)"
          >
            ⌘K
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="sidebar-nav" aria-label="Admin navigation">
          {displayGroups.map((group) => {
            const isCollapsed = collapsedGroups.has(group.label) && !searchQuery.trim();
            return (
              <div key={group.label} className="nav-group">
                <div
                  className="nav-label"
                  onClick={() => !searchQuery.trim() && toggleGroup(group.label)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (!searchQuery.trim()) toggleGroup(group.label);
                    }
                  }}
                >
                  <span>{group.label}</span>
                  {!searchQuery.trim() &&
                    (isCollapsed ? (
                      <span style={{ opacity: 0.45 }}>
                        <RiArrowRightSLine size={12} />
                      </span>
                    ) : (
                      <span style={{ opacity: 0.3 }}>
                        <RiArrowDownSLine size={12} />
                      </span>
                    ))}
                </div>
                {!isCollapsed &&
                  group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`nav-item${isActive(item.href) ? " active" : ""}`}
                      onClick={close}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                      {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                        <span
                          className={`kr-badge ${item.badgeTone ?? "warning"}`}
                          style={{
                            marginLeft: "auto",
                            fontSize: 10,
                            padding: "1px 6px",
                          }}
                        >
                          {item.badgeCount > 99 ? "99+" : item.badgeCount}
                        </span>
                      )}
                    </Link>
                  ))}
              </div>
            );
          })}

          {displayGroups.length === 0 && searchQuery.trim() && (
            <div
              style={{
                padding: "20px 10px",
                textAlign: "center",
                fontSize: 12,
                color: "var(--admin-text-3)",
              }}
            >
              No match for &ldquo;{searchQuery}&rdquo;
            </div>
          )}
        </nav>

        {/* Footer */}
        <div className="sidebar-footer">
          <Link
            href="/settings"
            className={`nav-item${pathname.startsWith("/settings") ? " active" : ""}`}
            onClick={close}
          >
            <RiSettings3Line size={16} />
            <span>Settings</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="nav-item"
            style={{
              width: "100%",
              textAlign: "left",
              border: "none",
              background: "none",
              cursor: "pointer",
              color: "var(--admin-error)",
              fontFamily: "inherit",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--admin-error-dim)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "none";
            }}
          >
            <RiLogoutBoxLine size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
