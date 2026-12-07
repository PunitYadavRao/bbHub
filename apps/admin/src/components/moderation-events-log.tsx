"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { RiFileList3Line, RiRefreshLine } from "react-icons/ri";
import { DataTablePagination } from "@/components/data-table-pagination";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import { adminApi, formatDateTime } from "@/lib/api";

export interface ModerationEventRow {
  id: string;
  campusName: string | null;
  targetType: string;
  targetId: string | null;
  preview: string | null;
  source: "model" | "system" | "human";
  decision: string;
  modelName: string | null;
  modelVersion: string | null;
  scores: Record<string, number> | null;
  reason: string | null;
  details: Record<string, unknown> | null;
  actor: string | null;
  createdAt: string;
}

/** Filter chips: who decided, and a few decisions worth jumping to. */
const FILTERS: Array<{ key: string; label: string; source?: string; decision?: string }> = [
  { key: "all", label: "All" },
  { key: "human", label: "Moderators", source: "human" },
  { key: "model", label: "Model", source: "model" },
  { key: "system", label: "System", source: "system" },
  { key: "queued", label: "Queued", decision: "queued" },
  { key: "auto_hidden", label: "Auto-hidden", decision: "auto_hidden" },
  { key: "ban", label: "Bans", decision: "ban" },
];

function sourceVariant(source: string) {
  return source === "human" ? "info" : source === "model" ? "gold" : "neutral";
}

function topScore(scores: Record<string, number> | null) {
  if (!scores) return null;
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return top ? `${top[0]} ${top[1].toFixed(2)}` : null;
}

export function ModerationEventsLog() {
  const toast = useToast();
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    total: number;
    pageSize: number;
    events: ModerationEventRow[];
  } | null>(null);

  const load = useCallback(async () => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const params = new URLSearchParams({ page: String(page) });
    if (f.source) params.set("source", f.source);
    if (f.decision) params.set("decision", f.decision);
    try {
      setData(await adminApi(`/admin/moderation/events?${params}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't load moderation events");
    }
  }, [filter, page, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="kr-table-wrapper">
      <div className="kr-table-header" style={{ flexWrap: "wrap", gap: 8 }}>
        <div className="kr-tabs">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`kr-tab${filter === f.key ? " active" : ""}`}
              onClick={() => {
                setFilter(f.key);
                setPage(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="kr-btn kr-btn-sm"
          style={{ marginLeft: "auto" }}
          onClick={() => void load()}
        >
          <RiRefreshLine size={14} /> Refresh
        </button>
      </div>

      {!data ? (
        <TableSkeleton rows={6} />
      ) : data.events.length === 0 ? (
        <EmptyState
          icon={<RiFileList3Line size={38} />}
          title="No events"
          sub="Model checks, automatic queueing and moderator actions are recorded here."
        />
      ) : (
        <div className="kr-table-scroll">
          <table className="kr-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Source</th>
                <th>Decision</th>
                <th>Target</th>
                <th>By</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                    {formatDateTime(e.createdAt)}
                  </td>
                  <td>
                    <StatusBadge label={e.source} variant={sourceVariant(e.source)} dot={false} />
                  </td>
                  <td style={{ fontSize: 12, fontWeight: 600 }}>
                    {e.decision.replace(/_/g, " ")}
                    {topScore(e.scores) && (
                      <div style={{ fontWeight: 400, color: "var(--admin-text-3)" }}>
                        {topScore(e.scores)}
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: 12, maxWidth: 320 }}>
                    <div style={{ color: "var(--admin-text-3)" }}>
                      {e.targetType === "comment"
                        ? "Reply"
                        : e.targetType === "post"
                          ? "Post"
                          : "Account"}
                      {e.campusName ? ` · ${e.campusName}` : ""}
                    </div>
                    {e.targetId && (e.targetType === "post" || e.targetType === "comment") ? (
                      <Link
                        href={`/moderation/${e.targetType}/${e.targetId}`}
                        style={{
                          color: "var(--admin-text-2)",
                          display: "block",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {e.preview ?? "Open item"}
                      </Link>
                    ) : (
                      e.targetId && (
                        <span className="font-mono" style={{ fontSize: 11 }}>
                          {e.targetId.slice(0, 8)}…
                        </span>
                      )
                    )}
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {e.actor ?? (e.modelName ? `${e.modelName}` : "BBHub")}
                  </td>
                  <td style={{ fontSize: 12, maxWidth: 260, color: "var(--admin-text-2)" }}>
                    {e.reason ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.total > 0 && (
        <DataTablePagination
          page={page}
          pageSize={data.pageSize}
          total={data.total}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
