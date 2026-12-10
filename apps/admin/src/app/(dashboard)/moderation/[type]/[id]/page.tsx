"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  RiArrowLeftLine,
  RiCheckLine,
  RiDeleteBin6Line,
  RiEyeOffLine,
  RiForbidLine,
  RiUserUnfollowLine,
} from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { ModerationActionModal } from "@/components/moderation-action-modal";
import { useToast } from "@/components/toast";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/ui";
import {
  adminApi,
  formatDateTime,
  MODERATION_ACTION_LABELS,
  type ModerationActionName,
  type ModerationActionResult,
  type ModerationItemDetail,
  REPORT_REASON_LABELS,
} from "@/lib/api";

const ACTIONS: Array<{ action: ModerationActionName; icon: React.ReactNode }> = [
  { action: "approve", icon: <RiCheckLine size={14} /> },
  { action: "hide", icon: <RiEyeOffLine size={14} /> },
  { action: "remove", icon: <RiDeleteBin6Line size={14} /> },
  { action: "shadowban", icon: <RiUserUnfollowLine size={14} /> },
  { action: "ban", icon: <RiForbidLine size={14} /> },
];

const muted = { fontSize: 11, color: "var(--admin-text-3)" } as const;

function contentState(status: string, moderationStatus: string) {
  if (status === "removed") return <StatusBadge label="Removed" variant="neutral" />;
  if (status === "held") return <StatusBadge label="Hidden" variant="error" />;
  if (moderationStatus === "reported") return <StatusBadge label="Reported" variant="warning" />;
  return <StatusBadge label="Live" variant="success" />;
}

function Bubble({
  label,
  body,
  meta,
  highlight,
  indent = 0,
}: {
  label: string;
  body: string;
  meta: React.ReactNode;
  highlight?: boolean;
  indent?: number;
}) {
  return (
    <div
      style={{
        marginLeft: Math.min(indent, 4) * 18,
        border: `1px solid ${highlight ? "var(--admin-brand)" : "var(--admin-border)"}`,
        borderRadius: 8,
        padding: 12,
        background: highlight ? "#fff5f5" : "var(--admin-surface)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          alignItems: "center",
          marginBottom: 4,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>{meta}</span>
      </div>
      <div style={{ fontSize: 13, color: "var(--admin-text-2)", whiteSpace: "pre-wrap" }}>
        {body}
      </div>
    </div>
  );
}

export default function ModerationItemPage() {
  const params = useParams<{ type: string; id: string }>();
  const { auditReason, refreshQueues } = useAdmin();
  const toast = useToast();
  const [data, setData] = useState<ModerationItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ModerationActionName | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(
        await adminApi<ModerationItemDetail>(`/admin/moderation/items/${params.type}/${params.id}`),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load this item");
    }
  }, [params.type, params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirm(input: { reason: string; banDays?: number | null }) {
    if (!pending || !data) return;
    setBusy(true);
    try {
      const res = await adminApi<ModerationActionResult>("/admin/moderation/actions", {
        method: "POST",
        body: JSON.stringify({
          items: [{ targetType: data.item.targetType, targetId: data.item.targetId }],
          action: pending,
          ...input,
        }),
      });
      if (res.failed.length > 0) toast.error(res.failed[0]!.error);
      else toast.success(`${MODERATION_ACTION_LABELS[pending]}: done`);
      setPending(null);
      await Promise.all([load(), refreshQueues()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That action failed");
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <EmptyState
        icon={<RiEyeOffLine size={38} />}
        title="Can't open this item"
        sub={error}
        action={
          <Link href="/moderation" className="kr-btn">
            Back to queue
          </Link>
        }
      />
    );
  }
  if (!data) return <TableSkeleton rows={6} />;

  const { item, author, thread, reports, history, identity } = data;
  const openReports = reports.filter((r) => r.status === "open");
  const reasonCounts = openReports.reduce<Record<string, number>>((acc, r) => {
    acc[r.reason] = (acc[r.reason] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <div className="page-header">
        <div>
          <Link
            href="/moderation"
            style={{ ...muted, display: "inline-flex", gap: 4, alignItems: "center" }}
          >
            <RiArrowLeftLine size={12} /> Moderation queue
          </Link>
          <h1 className="page-title" style={{ marginTop: 4 }}>
            {item.targetType === "post" ? "Reported post" : "Reported reply"}
          </h1>
          <p className="page-sub">
            {item.campusName} · posted {formatDateTime(item.createdAt)}
          </p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {ACTIONS.map(({ action, icon }) => (
            <button
              key={action}
              type="button"
              className={`kr-btn kr-btn-sm${action === "approve" ? " kr-btn-primary" : " kr-btn-danger"}`}
              onClick={() => setPending(action)}
            >
              {icon} {MODERATION_ACTION_LABELS[action]}
            </button>
          ))}
        </div>
      </div>

      <div className="kr-grid-split">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="kr-card">
            <div className="kr-card-header">
              <h2 className="kr-card-title">Thread</h2>
              {contentState(item.status, item.moderationStatus)}
            </div>
            <div
              className="kr-card-body"
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              {thread.post && (
                <Bubble
                  label={`${thread.post.authorLabel} · OP`}
                  body={`${thread.post.title ? `${thread.post.title}\n\n` : ""}${thread.post.body}`}
                  highlight={thread.post.isTarget}
                  meta={
                    <>
                      {contentState(thread.post.status, thread.post.moderationStatus)}
                      <span style={muted}>{formatDateTime(thread.post.createdAt)}</span>
                    </>
                  }
                />
              )}
              {thread.comments.map((cm) => (
                <Bubble
                  key={cm.id}
                  label={`${cm.authorLabel}${cm.isOp ? " · OP" : ""}`}
                  body={cm.body}
                  indent={cm.depth + 1}
                  highlight={cm.isTarget}
                  meta={
                    <>
                      {cm.status !== "visible" && contentState(cm.status, cm.moderationStatus)}
                      <span style={muted}>{formatDateTime(cm.createdAt)}</span>
                    </>
                  }
                />
              ))}
              {thread.comments.length === 0 && <p style={muted}>No replies.</p>}
            </div>
          </div>

          <div className="kr-card">
            <div className="kr-card-header">
              <h2 className="kr-card-title">History</h2>
            </div>
            <div className="kr-card-body">
              {history.length === 0 ? (
                <p style={muted}>No moderation events yet.</p>
              ) : (
                <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
                  {history.map((h) => (
                    <li
                      key={h.id}
                      style={{
                        padding: "8px 0",
                        borderBottom: "1px solid var(--admin-border-muted)",
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <StatusBadge
                          dot={false}
                          label={h.source}
                          variant={
                            h.source === "human"
                              ? "info"
                              : h.source === "model"
                                ? "gold"
                                : "neutral"
                          }
                        />
                        <strong>{h.decision.replace(/_/g, " ")}</strong>
                        <span style={{ ...muted, marginLeft: "auto" }}>
                          {formatDateTime(h.createdAt)}
                        </span>
                      </div>
                      <div style={{ ...muted, marginTop: 3 }}>
                        {[
                          h.actor,
                          h.modelName &&
                            `${h.modelName}${h.modelVersion ? `@${h.modelVersion}` : ""}`,
                          h.reason,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="kr-card">
            <div className="kr-card-header">
              <h2 className="kr-card-title">Reports</h2>
              <span style={muted}>
                {openReports.length} open · {reports.length} total
              </span>
            </div>
            <div className="kr-card-body">
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 10 }}>
                {Object.entries(reasonCounts).map(([reason, n]) => (
                  <StatusBadge
                    key={reason}
                    dot={false}
                    variant={reason === "doxxing" || reason === "self_harm" ? "error" : "warning"}
                    label={`${REPORT_REASON_LABELS[reason] ?? reason} ×${n}`}
                  />
                ))}
              </div>
              {reports.length === 0 ? (
                <p style={muted}>No reports.</p>
              ) : (
                reports.map((r, i) => (
                  <div
                    key={`${r.createdAt}-${i}`}
                    style={{
                      padding: "6px 0",
                      borderBottom: "1px solid var(--admin-border-muted)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                      <strong>
                        {REPORT_REASON_LABELS[r.reason] ?? r.reason}
                        {identity?.reporters[i] && (
                          <Link
                            href={`/users?activity=${identity.reporters[i].userId}`}
                            style={{ fontWeight: 400, marginLeft: 6, color: "var(--admin-text-2)" }}
                          >
                            {identity.reporters[i].email ?? "email not on file"}
                          </Link>
                        )}
                      </strong>
                      <span style={muted}>
                        {r.status} · {formatDateTime(r.createdAt)}
                      </span>
                    </div>
                    {r.note && (
                      <div style={{ fontSize: 12, color: "var(--admin-text-2)", marginTop: 2 }}>
                        “{r.note}”
                      </div>
                    )}
                  </div>
                ))
              )}
              <p style={{ ...muted, marginBottom: 0 }}>
                {identity
                  ? "Reporter emails are shown to super admins only; this view is logged."
                  : "Reporters are never shown."}
              </p>
            </div>
          </div>

          <div className="kr-card">
            <div className="kr-card-header">
              <h2 className="kr-card-title">{author.ref}</h2>
              <StatusBadge
                label={author.status}
                variant={author.status === "active" ? "success" : "error"}
              />
            </div>
            <div className="kr-card-body">
              {author.bannedUntil && (
                <p style={{ fontSize: 12, marginTop: 0 }}>
                  Banned until {formatDateTime(author.bannedUntil)}
                </p>
              )}
              {author.isStaff && (
                <p style={{ fontSize: 12, marginTop: 0, color: "var(--admin-brand)" }}>
                  On the admin team: change their role before sanctioning.
                </p>
              )}
              {identity && (
                <p style={{ fontSize: 12, marginTop: 0 }}>
                  {identity.authorEmail ?? "Email not on file until their next sign-in"} ·{" "}
                  <Link href={`/users?activity=${identity.authorId}`}>All their activity</Link>
                </p>
              )}
              <p style={{ ...muted, marginTop: 0 }}>
                Other content by this author on {item.campusName}.
                {identity ? "" : " Identity stays sealed."}
              </p>
              {[
                ...author.otherPosts.map((p) => ({ ...p, type: "Post" })),
                ...author.otherComments.map((c) => ({ ...c, title: null, type: "Reply" })),
              ]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .slice(0, 15)
                .map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: "6px 0",
                      borderBottom: "1px solid var(--admin-border-muted)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                      <span style={muted}>
                        {c.type} · {formatDateTime(c.createdAt)}
                      </span>
                      {contentState(c.status, c.moderationStatus)}
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--admin-text-2)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.title ? `${c.title}: ` : ""}
                      {c.body}
                    </div>
                  </div>
                ))}
              {author.otherPosts.length + author.otherComments.length === 0 && (
                <p style={muted}>Nothing else from this author.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <ModerationActionModal
        action={pending}
        count={1}
        defaultReason={auditReason}
        busy={busy}
        onClose={() => setPending(null)}
        onConfirm={confirm}
      />
    </div>
  );
}
