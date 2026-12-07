"use client";

import { MODERATION_CONFIG } from "@bbhub/config";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui";
import { MODERATION_ACTION_LABELS, type ModerationActionName } from "@/lib/api";

const ACTION_HELP: Record<ModerationActionName, string> = {
  approve: "Puts the item back on the site and dismisses its open reports.",
  hide: "Takes the item off the site. Approve can bring it back later.",
  remove: "Removes the item for good. Its reports are upheld.",
  shadowban:
    "Hides the item, and from now on the author's posts and replies are seen only by them.",
  ban: "Hides the item and blocks the author from posting, voting and reporting.",
};

const labelStyle = {
  display: "block",
  fontSize: 11,
  fontWeight: 600,
  textTransform: "uppercase" as const,
  letterSpacing: "0.05em",
  color: "var(--admin-text-3)",
  marginBottom: 6,
};

function banLabel(days: number | null) {
  if (days === null) return "Permanent";
  return days === 1 ? "1 day" : `${days} days`;
}

/** Confirms a moderation action: a reason for the log, and a ban length when banning. */
export function ModerationActionModal({
  action,
  count,
  defaultReason,
  busy,
  onClose,
  onConfirm,
}: {
  action: ModerationActionName | null;
  count: number;
  defaultReason: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (input: { reason: string; banDays?: number | null }) => Promise<void> | void;
}) {
  const [reason, setReason] = useState(defaultReason);
  const [banDays, setBanDays] = useState<string>("7");

  useEffect(() => {
    if (action) {
      setReason(defaultReason);
      setBanDays("7");
    }
  }, [action, defaultReason]);

  if (!action) return null;
  const valid = reason.trim().length >= 3 && reason.trim().length <= 300;
  const danger = action !== "approve";
  const label = MODERATION_ACTION_LABELS[action];

  return (
    <Modal
      open
      onClose={onClose}
      title={`${label}: ${count} ${count === 1 ? "item" : "items"}`}
      subtitle="Logged to moderation history and the audit log"
      footer={
        <>
          <button type="button" className="kr-btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={`kr-btn ${danger ? "kr-btn-danger" : "kr-btn-primary"}`}
            disabled={!valid || busy}
            onClick={() =>
              void onConfirm({
                reason: reason.trim(),
                ...(action === "ban"
                  ? { banDays: banDays === "permanent" ? null : Number(banDays) }
                  : {}),
              })
            }
          >
            {busy ? "Working…" : label}
          </button>
        </>
      }
    >
      <p style={{ fontSize: 13, color: "var(--admin-text-2)", marginTop: 0, marginBottom: 14 }}>
        {ACTION_HELP[action]}
      </p>
      {action === "ban" && (
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="ban-length" style={labelStyle}>
            Ban length
          </label>
          <select
            id="ban-length"
            className="kr-select"
            value={banDays}
            onChange={(e) => setBanDays(e.target.value)}
          >
            {MODERATION_CONFIG.banDurationsDays.map((d) => (
              <option key={String(d)} value={d === null ? "permanent" : String(d)}>
                {banLabel(d)}
              </option>
            ))}
          </select>
        </div>
      )}
      <label htmlFor="mod-reason" style={labelStyle}>
        Reason (3–300 characters)
      </label>
      <input
        id="mod-reason"
        type="text"
        value={reason}
        maxLength={300}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why is this action being taken?"
        className="kr-input"
      />
    </Modal>
  );
}
