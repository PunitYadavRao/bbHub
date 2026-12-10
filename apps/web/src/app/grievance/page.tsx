"use client";

import { Button } from "@bbhub/ui";
import { useState } from "react";
import { FiDownload, FiShield, FiTrash2 } from "react-icons/fi";
import { useAuth } from "@/components/auth-context";
import { apiFetch } from "@/lib/api";

export default function GrievancePage() {
  const { me, logout } = useAuth();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleExport() {
    const data = await apiFetch<Record<string, unknown>>("/me/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bbhub-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRevokeSessions() {
    await apiFetch("/me/revoke-sessions", { method: "POST" });
    await logout();
    setStatusMsg("All active sessions revoked across all devices.");
  }

  async function handleDelete(mode: "anonymize" | "remove") {
    await apiFetch("/me/account", {
      method: "DELETE",
      body: JSON.stringify({ mode }),
    });
    await logout();
    setStatusMsg("Account deleted per DPDP Act 2023 request.");
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="rounded-2xl border border-[#e7e7e5] bg-white p-6">
        <p className="font-mono-label text-[11px] text-[#E8262B]">
          IT Rules 2021 &amp; DPDP Act 2023
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0d0d0d]">
          Grievance Officer &amp; Data Rights
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#555]">
          BBHub operates as a student-run intermediary. Emails are never stored in plain text (a
          salted HMAC digest for duplicate-account and ban enforcement, and an encrypted copy only
          super administrators can open), EXIF metadata is stripped from uploads, and IP addresses
          are rotated daily.
        </p>

        <div className="mt-4 rounded-xl bg-[#f6f6f4] p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-[#0d0d0d]">
            <FiShield className="size-4 text-[#E8262B]" /> Grievance &amp; Takedown Contact
          </p>
          <p className="mt-1 text-xs text-[#555]">
            Grievance Officer: BBHub Trust &amp; Safety Desk · Email:{" "}
            <span className="font-mono text-[#0d0d0d]">grievance@bbhub.app</span> · Response SLA: 24
            hours acknowledgement, 15 days resolution (72 hours for urgent doxxing/takedowns).
          </p>
        </div>

        {statusMsg && (
          <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {statusMsg}
          </p>
        )}

        {me?.authenticated && (
          <div className="mt-6 space-y-3 border-t border-[#e7e7e5] pt-5">
            <h2 className="text-sm font-bold text-[#0d0d0d]">Your data controls</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={handleExport}>
                <FiDownload className="size-4" /> Export my data (JSON)
              </Button>
              <Button variant="secondary" size="sm" onClick={handleRevokeSessions}>
                <FiShield className="size-4" /> Revoke all sessions
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleDelete("anonymize")}>
                <FiTrash2 className="size-4" /> Delete account (keep posts anonymous)
              </Button>
              <Button variant="danger" size="sm" onClick={() => handleDelete("remove")}>
                <FiTrash2 className="size-4" /> Delete account &amp; remove posts
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
