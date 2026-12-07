"use client";

import type { ReportReason } from "@bbhub/config";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiFlag } from "react-icons/fi";
import { apiFetch } from "@/lib/api";
import { useAuth } from "./auth-context";

const REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: "harassment", label: "Harassment or bullying" },
  { value: "hate", label: "Hate speech" },
  { value: "self_harm", label: "Self-harm or suicide" },
  { value: "doxxing", label: "Doxxing: reveals who someone is" },
  { value: "personal_info", label: "Personal info (phone, address, roll no.)" },
  { value: "spam", label: "Spam or scam" },
  { value: "other", label: "Something else" },
];

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 4000);
    return () => clearTimeout(id);
  }, [onDone]);
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4"
    >
      <div className="max-w-sm rounded-lg bg-[#0d0d0d] px-4 py-2.5 text-xs font-medium text-white">
        {message}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Report a post or comment: pick a reason, it is sent, a toast confirms. Nobody else ever
 * learns who reported, and the reply never says how many others did.
 */
export function ReportButton({
  targetType,
  targetId,
  campus,
  variant,
  reported = false,
  onReported,
  className = "",
}: {
  targetType: "post" | "comment";
  targetId: string;
  campus: { id: string; name: string; slug: string };
  variant: "post" | "comment";
  reported?: boolean;
  onReported?: () => void;
  className?: string;
}) {
  const { me, openJoinModal } = useAuth();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(reported);
  const [sending, setSending] = useState(false);
  const [noteFor, setNoteFor] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reported) setDone(true);
  }, [reported]);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle() {
    if (!me?.authenticated) {
      openJoinModal({ campusId: campus.id, campusName: campus.name, campusSlug: campus.slug });
      return;
    }
    setNoteFor(null);
    setNote("");
    setOpen((v) => !v);
  }

  async function send(reason: ReportReason, withNote?: string) {
    setSending(true);
    try {
      const res = await apiFetch<{ ok: boolean; alreadyReported?: boolean }>("/reports", {
        method: "POST",
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          ...(withNote?.trim() ? { note: withNote.trim() } : {}),
        }),
      });
      setDone(true);
      setOpen(false);
      onReported?.();
      setToast(
        res.alreadyReported
          ? "You've already reported this. Our moderators have it."
          : reason === "self_harm"
            ? "Thanks. We'll look at this quickly. If someone is in danger, call Tele-MANAS 14416."
            : "Thanks. A moderator will take a look. Nobody can see who reported.",
      );
    } catch {
      setToast("Couldn't send that report. Try again in a bit.");
    } finally {
      setSending(false);
    }
  }

  const trigger =
    variant === "post"
      ? "inline-flex items-center gap-1.5 rounded-md border border-[#E8262B]/40 px-2.5 py-1 text-xs font-semibold text-[#E8262B] transition-colors hover:bg-[#E8262B] hover:text-white disabled:border-[#d6d6d3] disabled:text-[#6f6f6f] disabled:hover:bg-transparent"
      : "inline-flex items-center gap-1 text-[11px] font-medium text-[#6f6f6f] hover:text-[#E8262B] disabled:hover:text-[#6f6f6f]";

  return (
    <div ref={wrapRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={toggle}
        disabled={done || sending}
        aria-haspopup="menu"
        aria-expanded={open}
        className={trigger}
      >
        <FiFlag className={variant === "post" ? "size-3.5" : "size-3"} />{" "}
        {done ? "Reported" : "Report"}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Why are you reporting this?"
          className={`absolute top-full z-30 mt-2 w-64 rounded-xl border border-[#e7e7e5] bg-white p-1.5 text-left ${
            variant === "post" ? "right-0" : "left-0"
          }`}
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold text-[#6f6f6f]">
            Why are you reporting this?
          </p>
          {noteFor ? (
            <form
              className="space-y-2 p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                void send(noteFor, note);
              }}
            >
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={3}
                autoFocus
                placeholder="Tell us what's wrong (optional)"
                className="w-full resize-none rounded-lg border border-[#e7e7e5] p-2 text-xs text-[#262626] outline-none focus:border-[#E8262B]"
              />
              <button
                type="submit"
                disabled={sending}
                className="w-full rounded-lg bg-[#E8262B] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
              >
                {sending ? "Sending..." : "Send report"}
              </button>
            </form>
          ) : (
            REASONS.map((r) => (
              <button
                key={r.value}
                type="button"
                role="menuitem"
                disabled={sending}
                onClick={() => (r.value === "other" ? setNoteFor("other") : void send(r.value))}
                className="block w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-[#262626] hover:bg-red-50 hover:text-[#E8262B] disabled:opacity-60"
              >
                {r.label}
              </button>
            ))
          )}
        </div>
      )}

      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
    </div>
  );
}
