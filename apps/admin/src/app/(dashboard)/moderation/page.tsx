"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  RiAlarmWarningLine,
  RiCheckLine,
  RiDeleteBin6Line,
  RiEyeOffLine,
  RiFlagLine,
  RiForbidLine,
  RiRefreshLine,
  RiSearchLine,
  RiUserUnfollowLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { DataTablePagination } from "@/components/data-table-pagination";
import { ModerationActionModal } from "@/components/moderation-action-modal";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  adminApi,
  formatDateTime,
  MODERATION_ACTION_LABELS,
  type ModerationActionName,
  type ModerationActionResult,
  type ModerationQueueItem,
  type ModerationQueueResponse,
  type ModerationTab,
  REPORT_REASON_LABELS,
  timeAgo,
} from "@/lib/api";

const TABS: Array<{ key: ModerationTab; label: string }> = [
  { key: "reported", label: "Reported" },
  { key: "hidden", label: "Hidden" },
  { key: "actioned", label: "Recently actioned" },
];

const ACTION_ICONS: Record<ModerationActionName, React.ReactNode> = {
  approve: <RiCheckLine size={13} />,
  hide: <RiEyeOffLine size={13} />,
  remove: <RiDeleteBin6Line size={13} />,
  shadowban: <RiUserUnfollowLine size={13} />,
  ban: <RiForbidLine size={13} />,
};

const ACTIONS: ModerationActionName[] = ["approve", "hide", "remove", "shadowban", "ban"];

const key = (i: { targetType: string; targetId: string }) => `${i.targetType}:${i.targetId}`;

function ReasonChips({ reasons }: { reasons: Record<string, number> }) {
  const entries = Object.entries(reasons).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) return <span style={{ color: "var(--admin-text-3)" }}>—</span>;
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
      {entries.map(([reason, n]) => (
        <StatusBadge
          key={reason}
          dot={false}
          variant={reason === "doxxing" || reason === "self_harm" ? "error" : "warning"}
          label={`${REPORT_REASON_LABELS[reason] ?? reason}${n > 1 ? ` ×${n}` : ""}`}
        />
      ))}
    </div>
  );
}

function stateBadge(item: ModerationQueueItem) {
  if (item.status === "removed") return <StatusBadge label="Removed" variant="neutral" />;
  if (item.status === "held") return <StatusBadge label="Hidden" variant="error" />;
  if (item.moderationStatus === "reported") return <StatusBadge label="Live" variant="warning" />;
  return <StatusBadge label="Live" variant="success" />;
}

export default function ModerationPage() {
  const { auditReason, refreshQueues } = useAdmin();
  const toast = useToast();

  const [tab, setTab] = useState<ModerationTab>("reported");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<ModerationQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState<{
    action: ModerationActionName;
    items: ModerationQueueItem[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ tab, page: String(page) });
      if (query) params.set("q", query);
      setData(await adminApi<ModerationQueueResponse>(`/admin/moderation/queue?${params}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load the queue");
    } finally {
      setLoading(false);
    }
  }, [tab, page, query, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => setSelected([]), [tab, page, query]);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const items = data?.items ?? [];
  const selectedItems = items.filter((i) => selected.includes(key(i)));
  const allSelected = items.length > 0 && items.every((i) => selected.includes(key(i)));

  async function confirm(input: { reason: string; banDays?: number | null }) {
    if (!pending) return;
    setSubmitting(true);
    try {
      const res = await adminApi<ModerationActionResult>("/admin/moderation/actions", {
        method: "POST",
        body: JSON.stringify({
          items: pending.items.map((i) => ({ targetType: i.targetType, targetId: i.targetId })),
          action: pending.action,
          ...input,
        }),
      });
      const label = MODERATION_ACTION_LABELS[pending.action];
      if (res.failed.length === 0) {
        toast.success(
          `${label}: done for ${res.processed} ${res.processed === 1 ? "item" : "items"}`,
        );
      } else {
        toast.error(
          `${label}: ${res.processed} done, ${res.failed.length} skipped (${res.failed[0]!.error})`,
        );
      }
      setPending(null);
      setSelected([]);
      await Promise.all([load(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That action failed");
    } finally {
      setSubmitting(false);
    }
  }

  const counts = data?.counts;
  const tabCount = (t: ModerationTab) =>
    t === "reported" ? counts?.reported : t === "hidden" ? counts?.hidden : undefined;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Moderation Queue</h1>
          <p className="page-sub">
            Doxxing reports first, then the most-reported. Authors show only as an opaque number.
          </p>
        </div>
        <button type="button" className="kr-btn" onClick={() => void load()}>
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      {counts && counts.priority > 0 && (
        <div
          className="kr-card"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 14px",
            marginBottom: 14,
            borderColor: "var(--admin-brand)",
            color: "var(--admin-brand)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <RiAlarmWarningLine size={16} />
          {counts.priority} doxxing {counts.priority === 1 ? "report needs" : "reports need"} review
          now.
        </div>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 18,
        }}
      >
        <div className="kr-tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`kr-tab${tab === t.key ? " active" : ""}`}
              onClick={() => {
                setTab(t.key);
                setPage(1);
              }}
            >
              {t.label}
              {tabCount(t.key) !== undefined && (
                <span className="kr-tab-count">{tabCount(t.key)}</span>
              )}
            </button>
          ))}
        </div>

        {selectedItems.length > 0 && (
          <div
            role="toolbar"
            aria-label="Bulk actions"
            style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
          >
            <span style={{ fontSize: 12, color: "var(--admin-text-3)", marginRight: 4 }}>
              {selectedItems.length} selected
            </span>
            {ACTIONS.map((a) => (
              <button
                key={a}
                type="button"
                className={`kr-btn kr-btn-sm${a === "approve" ? "" : " kr-btn-danger"}`}
                onClick={() => setPending({ action: a, items: selectedItems })}
              >
                {ACTION_ICONS[a]} {MODERATION_ACTION_LABELS[a]}
              </button>
            ))}
            <button
              type="button"
              className="kr-btn kr-btn-sm kr-btn-ghost"
              onClick={() => setSelected([])}
            >
              Clear
            </button>
          </div>
        )}
      </div>

      <div className="kr-table-wrapper">
        <div className="kr-table-header">
          <div className="kr-input-with-icon" style={{ width: 320, maxWidth: "100%" }}>
            <RiSearchLine size={14} className="kr-input-icon" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search post and reply text…"
              className="kr-input"
              maxLength={80}
            />
          </div>
          <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--admin-text-3)" }}>
            {data?.total ?? 0} items
          </span>
        </div>

        {loading && !data ? (
          <TableSkeleton rows={6} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<RiFlagLine size={38} />}
            title={tab === "actioned" ? "Nothing actioned this week" : "Queue is clear"}
            sub={
              tab === "reported"
                ? "Items land here after 3 reports, or straight away for doxxing."
                : tab === "hidden"
                  ? "Items hidden by reports or the model wait here for a decision."
                  : "Approve, hide, remove and sanctions from the last 7 days show here."
            }
          />
        ) : (
          <div className="kr-table-scroll">
            <table className="kr-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? [] : items.map(key))}
                      aria-label="Select all on this page"
                    />
                  </th>
                  <th>Preview</th>
                  <th>Reasons</th>
                  <th>Reports</th>
                  <th>{tab === "actioned" ? "Action" : "Age"}</th>
                  <th>State</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const k = key(item);
                  return (
                    <tr key={k}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.includes(k)}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked ? [...prev, k] : prev.filter((x) => x !== k),
                            )
                          }
                          aria-label="Select item"
                        />
                      </td>
                      <td style={{ maxWidth: 420 }}>
                        <Link
                          href={`/moderation/${item.targetType}/${item.targetId}`}
                          style={{ color: "inherit", textDecoration: "none" }}
                        >
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              alignItems: "center",
                              fontSize: 11,
                              color: "var(--admin-text-3)",
                              marginBottom: 3,
                            }}
                          >
                            {item.priority && (
                              <StatusBadge label="Priority" variant="error" dot={false} />
                            )}
                            <span>
                              {item.targetType === "comment" ? "Reply" : "Post"} · {item.campusName}
                            </span>
                          </div>
                          {item.title && (
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{item.title}</div>
                          )}
                          <div
                            style={{
                              fontSize: 13,
                              color: "var(--admin-text-2)",
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {item.preview}
                          </div>
                        </Link>
                      </td>
                      <td>
                        <ReasonChips reasons={item.reasons} />
                      </td>
                      <td className="font-mono" style={{ fontWeight: 700 }}>
                        {tab === "actioned" ? item.reportTotal : item.reportCount}
                      </td>
                      <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                        {tab === "actioned" ? (
                          <>
                            <div style={{ fontWeight: 600 }}>
                              {item.lastAction
                                ? (MODERATION_ACTION_LABELS[
                                    item.lastAction as ModerationActionName
                                  ] ?? item.lastAction)
                                : "—"}
                            </div>
                            <div style={{ color: "var(--admin-text-3)" }}>
                              {item.actedBy} · {item.actedAt ? timeAgo(item.actedAt) : ""}
                            </div>
                          </>
                        ) : (
                          <span
                            title={formatDateTime(
                              item.firstReportedAt ?? item.hiddenAt ?? item.createdAt,
                            )}
                          >
                            {timeAgo(item.firstReportedAt ?? item.hiddenAt ?? item.createdAt)}
                          </span>
                        )}
                      </td>
                      <td>{stateBadge(item)}</td>
                      <td>
                        <div style={{ display: "flex", gap: 4 }}>
                          {ACTIONS.map((a) => (
                            <button
                              key={a}
                              type="button"
                              className={`kr-btn kr-btn-sm kr-btn-icon${a === "approve" ? "" : " kr-btn-danger"}`}
                              title={MODERATION_ACTION_LABELS[a]}
                              aria-label={MODERATION_ACTION_LABELS[a]}
                              onClick={() => setPending({ action: a, items: [item] })}
                            >
                              {ACTION_ICONS[a]}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && (
          <DataTablePagination
            page={page}
            pageSize={data.pageSize}
            total={data.total}
            selectedCount={selectedItems.length}
            onPageChange={setPage}
          />
        )}
      </div>

      <ModerationActionModal
        action={pending?.action ?? null}
        count={pending?.items.length ?? 0}
        defaultReason={auditReason}
        busy={submitting}
        onClose={() => setPending(null)}
        onConfirm={confirm}
      />
    </div>
  );
}
