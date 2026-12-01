"use client";

import { useRouter } from "next/navigation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  RiAddLine,
  RiArrowRightLine,
  RiCheckDoubleLine,
  RiDashboardLine,
  RiDatabase2Line,
  RiFileList3Line,
  RiFlagLine,
  RiFlashlightLine,
  RiGlobalLine,
  RiGroupLine,
  RiLock2Line,
  RiSearchLine,
  RiSettings3Line,
  RiShieldLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { isDataEditorOrStaff, isStaffRole } from "@/lib/api";

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  href: string;
  icon: React.ReactNode;
  group: string;
  visible?: boolean;
}

const GROUP_ORDER = [
  "Quick Actions",
  "Overview",
  "Campus & Identity",
  "Trust & Safety",
  "Platform & Data",
  "Settings",
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { user } = useAdmin();

  const staff = isStaffRole(user?.role);
  const dataEditor = isDataEditorOrStaff(user?.role);
  const superAdmin = user?.role === "super_admin";

  const commands: CommandItem[] = useMemo(
    () => [
      {
        id: "new-drop",
        label: "Schedule 9 PM Drop",
        description: "Publish a global or campus prompt",
        href: "/drops?new=1",
        icon: <RiAddLine size={15} />,
        group: "Quick Actions",
      },
      {
        id: "dry-run-import",
        label: "Run Dataset Import",
        description: "OpenAlex / ROR / Hipo / AISHE ingestion",
        href: "/imports",
        icon: <RiDatabase2Line size={15} />,
        group: "Quick Actions",
        visible: dataEditor,
      },
      {
        id: "lookup-user",
        label: "Lookup User",
        description: "Search by @handle or exact email",
        href: "/users",
        icon: <RiGroupLine size={15} />,
        group: "Quick Actions",
        visible: staff,
      },
      {
        id: "dashboard",
        label: "Dashboard",
        description: "Growth metrics & queue SLA",
        href: "/",
        icon: <RiDashboardLine size={15} />,
        group: "Overview",
      },
      {
        id: "campuses",
        label: "Campuses",
        description: "Directory, status overrides & merging",
        href: "/campuses",
        icon: <RiGlobalLine size={15} />,
        group: "Campus & Identity",
      },
      {
        id: "domains",
        label: "Domains",
        description: "Approve or block campus email domains",
        href: "/domains",
        icon: <RiShieldLine size={15} />,
        group: "Campus & Identity",
      },
      {
        id: "verifications",
        label: "Verification Queue",
        description: "ID card, vouch & domain proposals",
        href: "/verifications",
        icon: <RiCheckDoubleLine size={15} />,
        group: "Campus & Identity",
      },
      {
        id: "users",
        label: "Users & Roles",
        description: "Manage roles, status & trust levels",
        href: "/users",
        icon: <RiGroupLine size={15} />,
        group: "Campus & Identity",
        visible: staff,
      },
      {
        id: "moderation",
        label: "Moderation Queue",
        description: "Review flagged posts & opaque history",
        href: "/moderation",
        icon: <RiFlagLine size={15} />,
        group: "Trust & Safety",
      },
      {
        id: "legal",
        label: "Legal Author Reveal",
        description: "Two-admin warrant approval gate",
        href: "/legal",
        icon: <RiLock2Line size={15} />,
        group: "Trust & Safety",
        visible: superAdmin,
      },
      {
        id: "audit",
        label: "Audit Log",
        description: "Append-only operational ledger",
        href: "/audit",
        icon: <RiFileList3Line size={15} />,
        group: "Trust & Safety",
        visible: staff,
      },
      {
        id: "drops",
        label: "9 PM Drops",
        description: "Question bank & active drops",
        href: "/drops",
        icon: <RiFlashlightLine size={15} />,
        group: "Platform & Data",
      },
      {
        id: "imports",
        label: "Dataset Imports",
        description: "Fuzzy-match queue & sync runs",
        href: "/imports",
        icon: <RiDatabase2Line size={15} />,
        group: "Platform & Data",
        visible: dataEditor,
      },
      {
        id: "settings",
        label: "Settings",
        description: "Session, audit reason & RBAC matrix",
        href: "/settings",
        icon: <RiSettings3Line size={15} />,
        group: "Settings",
      },
    ],
    [dataEditor, staff, superAdmin],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        setQuery("");
        setSelected(0);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 40);
  }, [open]);

  const visibleCommands = useMemo(() => commands.filter((c) => c.visible !== false), [commands]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visibleCommands.filter(
      (c) =>
        !q ||
        c.label.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q),
    );
  }, [visibleCommands, query]);

  const groups: Record<string, CommandItem[]> = {};
  for (const item of filtered) {
    groups[item.group] = [...(groups[item.group] ?? []), item];
  }

  const orderedGroups = GROUP_ORDER.filter((g) => groups[g]?.length);
  const flatFiltered = orderedGroups.flatMap((g) => groups[g] ?? []);

  function navigate(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, Math.max(0, flatFiltered.length - 1)));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    }
    if (e.key === "Enter" && flatFiltered[selected]) {
      navigate(flatFiltered[selected].href);
    }
  }

  if (!open) return null;

  let itemIdx = -1;

  return (
    <>
      <div
        onClick={() => setOpen(false)}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.5)",
          zIndex: 200,
          backdropFilter: "blur(4px)",
        }}
      />

      <div
        style={{
          position: "fixed",
          top: "18%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "min(580px, 92vw)",
          background: "var(--admin-surface)",
          border: "1px solid var(--admin-border)",
          borderRadius: "var(--r-card)",
          boxShadow: "0 20px 60px rgba(0,0,0,0.14), 0 4px 16px rgba(0,0,0,0.06)",
          zIndex: 201,
          overflow: "hidden",
          animation: "cmdSlideIn 0.15s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "14px 16px",
            borderBottom: "1px solid var(--admin-border)",
          }}
        >
          <span style={{ color: "var(--admin-text-3)", flexShrink: 0 }}>
            <RiSearchLine size={17} />
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search pages, queues, actions…"
            style={{
              flex: 1,
              background: "none",
              border: "none",
              outline: "none",
              color: "var(--admin-text)",
              fontSize: 14,
              fontFamily: "inherit",
            }}
          />
          <kbd
            style={{
              fontSize: 10,
              color: "var(--admin-text-3)",
              background: "var(--admin-surface-2)",
              border: "1px solid var(--admin-border)",
              borderRadius: 4,
              padding: "2px 6px",
              fontFamily: "inherit",
              flexShrink: 0,
            }}
          >
            ESC
          </kbd>
        </div>

        <div style={{ maxHeight: 400, overflowY: "auto", padding: 6 }}>
          {flatFiltered.length === 0 && (
            <div
              style={{
                padding: 32,
                textAlign: "center",
                fontSize: 13,
                color: "var(--admin-text-3)",
              }}
            >
              No results for &ldquo;{query}&rdquo;
            </div>
          )}

          {orderedGroups.map((group) => {
            const items = groups[group] ?? [];
            return (
              <div key={group}>
                <div
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    color: "var(--admin-text-3)",
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    padding: "8px 10px 4px",
                  }}
                >
                  {group}
                </div>
                {items.map((item) => {
                  itemIdx += 1;
                  const idx = itemIdx;
                  const isSelected = selected === idx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.href)}
                      onMouseEnter={() => setSelected(idx)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        width: "100%",
                        padding: "9px 10px",
                        border: "none",
                        borderRadius: "var(--r-sm)",
                        background: isSelected ? "var(--admin-surface-2)" : "transparent",
                        color: isSelected ? "var(--admin-text)" : "var(--admin-text-2)",
                        cursor: "pointer",
                        textAlign: "left",
                        fontSize: 13,
                        fontFamily: "inherit",
                        transition: "all 80ms ease",
                      }}
                    >
                      <span
                        style={{
                          color: isSelected ? "var(--admin-accent)" : "var(--admin-text-3)",
                          flexShrink: 0,
                        }}
                      >
                        {item.icon}
                      </span>
                      <span style={{ flex: 1, fontWeight: 500 }}>{item.label}</span>
                      {item.description && (
                        <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                          {item.description}
                        </span>
                      )}
                      {isSelected && (
                        <span style={{ color: "var(--admin-text-3)", flexShrink: 0 }}>
                          <RiArrowRightLine size={13} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div
          style={{
            padding: "8px 14px",
            borderTop: "1px solid var(--admin-border)",
            display: "flex",
            gap: 16,
            fontSize: 10,
            color: "var(--admin-text-3)",
            alignItems: "center",
          }}
        >
          <span>
            <kbd
              style={{
                background: "var(--admin-surface-2)",
                border: "1px solid var(--admin-border)",
                borderRadius: 3,
                padding: "1px 4px",
              }}
            >
              ↑↓
            </kbd>{" "}
            navigate
          </span>
          <span>
            <kbd
              style={{
                background: "var(--admin-surface-2)",
                border: "1px solid var(--admin-border)",
                borderRadius: 3,
                padding: "1px 4px",
              }}
            >
              ↵
            </kbd>{" "}
            open
          </span>
          <span>
            <kbd
              style={{
                background: "var(--admin-surface-2)",
                border: "1px solid var(--admin-border)",
                borderRadius: 3,
                padding: "1px 4px",
              }}
            >
              ⌘K
            </kbd>{" "}
            toggle
          </span>
          <span style={{ marginLeft: "auto" }}>{flatFiltered.length} results</span>
        </div>
      </div>
    </>
  );
}
