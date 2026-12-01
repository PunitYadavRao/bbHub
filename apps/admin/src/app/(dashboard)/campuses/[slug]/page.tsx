"use client";

import { MODULE_KEYS } from "@bbhub/config";
import { CampusMonogram } from "@bbhub/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import React, { useCallback, useEffect, useState } from "react";
import {
  RiArrowLeftLine,
  RiCheckLine,
  RiExternalLinkLine,
  RiPuzzleLine,
  RiSaveLine,
  RiShieldLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { useToast } from "@/components/toast";
import { EmptyState, Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import { type CampusDetail, type CampusSummary, adminApi, isStaffRole } from "@/lib/api";

const WEB_BASE = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

const MODULE_LABELS: Record<string, { name: string; desc: string }> = {
  drop: { name: "9 PM Drop", desc: "Nightly question prompt + 24h crown" },
  "top-10": { name: "Top 10 Today", desc: "Daily ranked posts & archive snapshots" },
  mess: { name: "Mess Ratings", desc: "Meal ratings & daily menu scoreboard" },
  wordle: { name: "Campus Wordle", desc: "Daily 5-letter campus word puzzle" },
  "hostel-league": { name: "Hostel League", desc: "Hostel points & weekly leaderboard" },
  issues: { name: "Issue Board", desc: "Tracked campus maintenance & ops issues" },
  qna: { name: "Applicant Q&A", desc: "Public questions answered by verified students" },
  "bench-wars": { name: "Bench Wars", desc: "Cross-campus activity competition" },
};

export default function CampusDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params.slug);
  const { user, auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [campus, setCampus] = useState<CampusDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingMeta, setSavingMeta] = useState(false);

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [tz, setTz] = useState("Asia/Kolkata");
  const [unlockThreshold, setUnlockThreshold] = useState(10);
  const [status, setStatus] = useState<CampusSummary["status"]>("seeded");
  const [metaReason, setMetaReason] = useState(auditReason);

  const [editingModule, setEditingModule] = useState<{
    key: string;
    enabled: boolean;
    configText: string;
  } | null>(null);
  const [savingModule, setSavingModule] = useState(false);

  const staff = isStaffRole(user?.role);

  const loadCampus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApi<{ campus: CampusDetail }>(`/campuses/${encodeURIComponent(slug)}`);
      setCampus(res.campus);
      setName(res.campus.name);
      setShortName(res.campus.shortName ?? "");
      setTz(res.campus.tz);
      setUnlockThreshold(res.campus.unlockThreshold);
      setStatus(res.campus.status);
    } catch {
      // Fallback for hidden campuses (public /:slug excludes hidden)
      try {
        const list = await adminApi<{ campuses: CampusSummary[] }>("/admin/campuses");
        const found = list.campuses.find((c) => c.slug === slug);
        if (found) {
          setCampus({
            ...found,
            domains: [],
            modules: MODULE_KEYS.map((key) => ({ key, enabled: false, config: {} })),
          });
          setName(found.name);
          setShortName(found.shortName ?? "");
          setTz(found.tz);
          setUnlockThreshold(found.unlockThreshold);
          setStatus(found.status);
        } else {
          setCampus(null);
        }
      } catch {
        setCampus(null);
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadCampus();
  }, [loadCampus]);

  async function saveMetadata(e: React.FormEvent) {
    e.preventDefault();
    if (!campus) return;
    setSavingMeta(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        shortName: shortName.trim() || null,
        tz: tz.trim(),
        unlockThreshold: Number(unlockThreshold),
        reason: metaReason.trim(),
      };
      if (staff) {
        payload.status = status;
      }
      await adminApi(`/admin/campuses/${campus.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      toast.success("Campus metadata saved to campus_overrides");
      await Promise.all([loadCampus(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save campus metadata");
    } finally {
      setSavingMeta(false);
    }
  }

  async function toggleModule(
    moduleKey: string,
    enabled: boolean,
    config: Record<string, unknown>,
  ) {
    if (!campus) return;
    try {
      await adminApi(`/admin/campuses/${campus.id}/modules`, {
        method: "POST",
        body: JSON.stringify({
          moduleKey,
          enabled,
          config,
          reason: auditReason,
        }),
      });
      toast.success(`Module "${moduleKey}" ${enabled ? "enabled" : "disabled"}`);
      await loadCampus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle module");
    }
  }

  async function saveModuleConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!campus || !editingModule) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(editingModule.configText) as Record<string, unknown>;
    } catch {
      toast.error("Config must be valid JSON");
      return;
    }

    setSavingModule(true);
    try {
      await adminApi(`/admin/campuses/${campus.id}/modules`, {
        method: "POST",
        body: JSON.stringify({
          moduleKey: editingModule.key,
          enabled: editingModule.enabled,
          config: parsed,
          reason: auditReason,
        }),
      });
      toast.success(`Saved configuration for ${editingModule.key}`);
      setEditingModule(null);
      await loadCampus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save module config");
    } finally {
      setSavingModule(false);
    }
  }

  if (loading) return <TableSkeleton rows={6} />;

  if (!campus) {
    return (
      <div className="kr-card">
        <EmptyState
          icon={<RiPuzzleLine size={38} />}
          title="Campus not found"
          sub={`No campus matched slug "${slug}".`}
          action={
            <Link href="/campuses" className="kr-btn kr-btn-primary">
              Back to Campuses
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Link href="/campuses" className="kr-btn kr-btn-ghost kr-btn-sm">
          <RiArrowLeftLine size={14} /> Back to Campuses
        </Link>
      </div>

      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <CampusMonogram
            campusId={campus.id}
            name={campus.name}
            shortName={campus.shortName}
            size={46}
          />
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h1 className="page-title">{campus.name}</h1>
              <StatusBadge
                label={campus.status}
                variant={
                  campus.status === "live"
                    ? "success"
                    : campus.status === "seeded"
                      ? "gold"
                      : "warning"
                }
              />
            </div>
            <p className="page-sub font-mono">
              {campus.id} · /{campus.slug} · {campus.memberCount}/{campus.unlockThreshold} members
            </p>
          </div>
        </div>

        <a
          href={`${WEB_BASE}/c/${campus.slug}`}
          target="_blank"
          rel="noreferrer"
          className="kr-btn"
        >
          View Public Page <RiExternalLinkLine size={14} />
        </a>
      </div>

      <div className="kr-grid-split">
        {/* Left: Metadata & Modules */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Protected Metadata Overrides */}
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">Metadata & Protected Overrides</span>
              <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                Survives monthly ROR / OpenAlex re-imports
              </span>
            </div>
            <form
              onSubmit={saveMetadata}
              className="kr-card-body"
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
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
                      marginBottom: 5,
                    }}
                  >
                    Official Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="kr-input"
                    required
                  />
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 5,
                    }}
                  >
                    Short Name
                  </label>
                  <input
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    className="kr-input"
                  />
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 5,
                    }}
                  >
                    IANA Timezone (9 PM Drop)
                  </label>
                  <input
                    value={tz}
                    onChange={(e) => setTz(e.target.value)}
                    className="kr-input font-mono"
                    required
                  />
                </div>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 5,
                    }}
                  >
                    Unlock Threshold
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={unlockThreshold}
                    onChange={(e) => setUnlockThreshold(Number(e.target.value))}
                    className="kr-input"
                  />
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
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
                      marginBottom: 5,
                    }}
                  >
                    Campus Status {staff ? "" : "(Staff Only)"}
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as CampusSummary["status"])}
                    disabled={!staff}
                    className="kr-select"
                  >
                    <option value="seeded">seeded</option>
                    <option value="live">live</option>
                    <option value="paused">paused</option>
                    <option value="hidden">hidden</option>
                  </select>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "var(--admin-text-3)",
                      marginBottom: 5,
                    }}
                  >
                    Audit Reason
                  </label>
                  <input
                    value={metaReason}
                    onChange={(e) => setMetaReason(e.target.value)}
                    className="kr-input"
                    required
                    minLength={3}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="submit"
                  className="kr-btn kr-btn-primary"
                  disabled={savingMeta || metaReason.trim().length < 3}
                >
                  <RiSaveLine size={14} />
                  {savingMeta ? "Saving…" : "Save Override"}
                </button>
              </div>
            </form>
          </div>

          {/* Campus Modules */}
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">
                <RiPuzzleLine size={16} /> Campus Modules ({campus.modules.length})
              </span>
              <span style={{ fontSize: 11, color: "var(--admin-text-3)" }}>
                Per-campus switches stored in campus_modules
              </span>
            </div>
            <div
              className="kr-card-body"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 12,
              }}
            >
              {campus.modules.map((mod) => {
                const info = MODULE_LABELS[mod.key] ?? { name: mod.key, desc: "" };
                return (
                  <div
                    key={mod.key}
                    style={{
                      border: "1px solid var(--admin-border)",
                      borderRadius: 10,
                      padding: 14,
                      background: mod.enabled ? "#FFFFFF" : "var(--admin-bg)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--admin-text)" }}>
                          {info.name}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--admin-text-3)", marginTop: 2 }}>
                          {info.desc}
                        </div>
                      </div>
                      <StatusBadge
                        label={mod.enabled ? "On" : "Off"}
                        variant={mod.enabled ? "success" : "neutral"}
                      />
                    </div>

                    <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                      <button
                        type="button"
                        className={`kr-btn kr-btn-sm${mod.enabled ? "" : " kr-btn-primary"}`}
                        onClick={() => void toggleModule(mod.key, !mod.enabled, mod.config)}
                      >
                        <RiCheckLine size={13} />
                        {mod.enabled ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        className="kr-btn kr-btn-sm"
                        onClick={() =>
                          setEditingModule({
                            key: mod.key,
                            enabled: mod.enabled,
                            configText: JSON.stringify(mod.config, null, 2),
                          })
                        }
                      >
                        Configure JSON
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Sidebar */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">
                <RiShieldLine size={15} /> Mapped Domains ({campus.domains.length})
              </span>
              <Link href="/domains" className="kr-btn kr-btn-ghost kr-btn-sm">
                All domains
              </Link>
            </div>
            <div
              className="kr-card-body"
              style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}
            >
              {campus.domains.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--admin-text-3)", margin: 0 }}>
                  No mapped email domains visible.
                </p>
              ) : (
                campus.domains.map((d) => (
                  <div
                    key={d.domain}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingBottom: 8,
                      borderBottom: "1px solid var(--admin-border-muted)",
                    }}
                  >
                    <div>
                      <div className="font-mono" style={{ fontSize: 12, fontWeight: 600 }}>
                        {d.domain}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--admin-text-3)" }}>{d.kind}</div>
                    </div>
                    <StatusBadge
                      label={d.status}
                      variant={
                        d.status === "active"
                          ? "success"
                          : d.status === "pending"
                            ? "warning"
                            : "error"
                      }
                    />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="kr-card">
            <div className="kr-card-header">
              <span className="kr-card-title">Geography & Metadata</span>
            </div>
            <div
              className="kr-card-body"
              style={{
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Type</span>
                <span style={{ fontWeight: 600 }}>{campus.type}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Location</span>
                <span style={{ fontWeight: 600 }}>
                  {[campus.city, campus.region, campus.countryCode].filter(Boolean).join(", ")}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Website</span>
                {campus.website ? (
                  <a
                    href={campus.website}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "var(--admin-text)", fontWeight: 600 }}
                  >
                    {campus.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : (
                  <span>—</span>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--admin-text-3)" }}>Aliases</span>
                <span style={{ textAlign: "right", maxWidth: 180 }}>
                  {campus.aliases.length > 0 ? campus.aliases.join(", ") : "None"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Module Config JSON Modal */}
      <Modal
        open={Boolean(editingModule)}
        onClose={() => setEditingModule(null)}
        title={`Configure Module: ${editingModule?.key ?? ""}`}
        subtitle="Edit JSON config (e.g. hostel list for hostel-league or meal slots for mess)"
        footer={
          <>
            <button type="button" className="kr-btn" onClick={() => setEditingModule(null)}>
              Cancel
            </button>
            <button
              type="submit"
              form="module-config-form"
              className="kr-btn kr-btn-primary"
              disabled={savingModule}
            >
              {savingModule ? "Saving…" : "Save Config"}
            </button>
          </>
        }
      >
        {editingModule && (
          <form id="module-config-form" onSubmit={saveModuleConfig}>
            <textarea
              rows={8}
              value={editingModule.configText}
              onChange={(e) => setEditingModule({ ...editingModule, configText: e.target.value })}
              className="kr-textarea font-mono"
            />
          </form>
        )}
      </Modal>
    </div>
  );
}
