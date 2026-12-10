"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/toast";
import { Modal, StatusBadge, TableSkeleton } from "@/components/ui";
import { REPORT_REASON_LABELS, type UserActivity, adminApi, formatDateTime } from "@/lib/api";

type Tab = "posts" | "comments" | "reports";

const muted = { fontSize: 11, color: "var(--admin-text-3)" } as const;

function excerpt(text: string | null, max = 160) {
  if (!text) return "(no text)";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function State({ status, moderationStatus }: { status: string; moderationStatus: string }) {
  if (status === "removed" || moderationStatus === "removed")
    return <StatusBadge label="Removed" variant="neutral" />;
  if (moderationStatus === "hidden" || status === "held")
    return <StatusBadge label="Hidden" variant="error" />;
  if (moderationStatus === "reported") return <StatusBadge label="Reported" variant="warning" />;
  return <StatusBadge label="Live" variant="success" />;
}

/**
 * Super admin view of one account: its sign-in email and everything it posted, commented and
 * reported. Opening it is written to the audit log by the API.
 */
export function UserActivityModal({
  userId,
  onClose,
}: {
  userId: string | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<UserActivity | null>(null);
  const [tab, setTab] = useState<Tab>("posts");

  useEffect(() => {
    if (!userId) return;
    setData(null);
    setTab("posts");
    let cancelled = false;
    adminApi<UserActivity>(`/admin/users/${userId}/activity`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Couldn't load this account");
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [userId, toast, onClose]);

  const u = data?.user;
  const tabs: Array<{ key: Tab; label: string; n: number }> = [
    { key: "posts", label: "Posts", n: data?.posts.length ?? 0 },
    { key: "comments", label: "Comments", n: data?.comments.length ?? 0 },
    { key: "reports", label: "Reports filed", n: data?.reports.length ?? 0 },
  ];

  return (
    <Modal
      open={Boolean(userId)}
      onClose={onClose}
      title={u ? (u.email ?? "No email on file yet") : "Account activity"}
      subtitle={
        u
          ? `${u.handle ? `@${u.handle}` : "Alias-only"} · ${u.role} · ${u.status} · joined ${formatDateTime(u.createdAt)} · this view is logged`
          : undefined
      }
    >
      {!data ? (
        <TableSkeleton rows={4} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 12 }}>
          {!data.user.email && (
            <p style={{ ...muted, margin: 0 }}>
              This account signed up before emails were kept. Its email appears after its next
              sign-in.
            </p>
          )}
          <div className="kr-tabs">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`kr-tab${tab === t.key ? " active" : ""}`}
                onClick={() => setTab(t.key)}
              >
                {t.label} ({t.n})
              </button>
            ))}
          </div>

          {tab === "posts" &&
            (data.posts.length === 0 ? (
              <p style={muted}>No posts.</p>
            ) : (
              data.posts.map((p) => (
                <Row
                  key={p.id}
                  href={`/moderation/post/${p.id}`}
                  text={p.title ? `${p.title} — ${p.body}` : p.body}
                  meta={`${p.kind} · ${p.reportCount} open reports · ${formatDateTime(p.createdAt)}`}
                  badge={<State status={p.status} moderationStatus={p.moderationStatus} />}
                />
              ))
            ))}

          {tab === "comments" &&
            (data.comments.length === 0 ? (
              <p style={muted}>No comments.</p>
            ) : (
              data.comments.map((cm) => (
                <Row
                  key={cm.id}
                  href={`/moderation/comment/${cm.id}`}
                  text={cm.body}
                  meta={`${cm.reportCount} open reports · ${formatDateTime(cm.createdAt)}`}
                  badge={<State status={cm.status} moderationStatus={cm.moderationStatus} />}
                />
              ))
            ))}

          {tab === "reports" &&
            (data.reports.length === 0 ? (
              <p style={muted}>No reports filed.</p>
            ) : (
              data.reports.map((r) => (
                <Row
                  key={r.id}
                  href={`/moderation/${r.targetType}/${r.targetId}`}
                  text={`${r.targetType === "post" ? "Post" : "Comment"}: ${r.excerpt ?? "(deleted)"}`}
                  meta={`${r.status}${r.note ? ` · “${r.note}”` : ""} · ${formatDateTime(r.createdAt)}`}
                  badge={
                    <StatusBadge
                      dot={false}
                      variant={
                        r.reason === "doxxing" || r.reason === "self_harm" ? "error" : "warning"
                      }
                      label={REPORT_REASON_LABELS[r.reason] ?? r.reason}
                    />
                  }
                />
              ))
            ))}
        </div>
      )}
    </Modal>
  );
}

function Row({
  href,
  text,
  meta,
  badge,
}: {
  href: string;
  text: string;
  meta: string;
  badge: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      style={{
        display: "flex",
        gap: 10,
        alignItems: "flex-start",
        justifyContent: "space-between",
        padding: "8px 0",
        borderBottom: "1px solid var(--admin-border-muted)",
        color: "inherit",
        textDecoration: "none",
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ color: "var(--admin-text)", wordBreak: "break-word" }}>{excerpt(text)}</div>
        <div style={muted}>{meta}</div>
      </div>
      <div style={{ flexShrink: 0 }}>{badge}</div>
    </Link>
  );
}
