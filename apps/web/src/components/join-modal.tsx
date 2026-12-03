"use client";

import type { CampusSummary } from "@bbhub/contracts";
import { compressImageInWorker, uploadBlobWithRetry } from "@bbhub/media";
import { Button } from "@bbhub/ui";
import { useEffect, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import {
  FiArrowRight,
  FiCheckCircle,
  FiCreditCard,
  FiGlobe,
  FiMail,
  FiRefreshCw,
  FiShield,
  FiUsers,
  FiX,
} from "react-icons/fi";
import { apiFetch, getApiBaseUrl } from "@/lib/api";

/** Why the Google round trip sent the visitor back to /join (`?error=` from the API). */
const GOOGLE_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in didn't finish. Please try again.",
  google_cancelled: "Google sign-in was cancelled.",
  google_token_failed: "Google couldn't confirm your sign-in. Please try again.",
  college_email_required: "Use your college Google account, not a personal Gmail.",
  unknown_domain:
    "We don't recognise that college's Google domain yet. Use the email code below, or propose your domain.",
};

type Props = {
  initialCampus?: {
    campusId?: string;
    campusName?: string;
    campusSlug?: string;
  };
  onClose: () => void;
  onVerified: () => Promise<void>;
  embedded?: boolean;
};

export function JoinModal({ initialCampus, onClose, onVerified, embedded = false }: Props) {
  const [step, setStep] = useState<"email" | "otp" | "handle" | "fallback">("email");
  const [fallbackTab, setFallbackTab] = useState<"domain" | "id_card" | "vouch">("domain");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [googleOpening, setGoogleOpening] = useState(false);
  const [domainHint, setDomainHint] = useState<{
    matched: boolean;
    blocked: boolean;
    reason?: string;
    campus: CampusSummary | null;
  } | null>(null);
  const [resolvedCampus, setResolvedCampus] = useState<{
    campusId?: string;
    campusName?: string;
  }>({
    campusId: initialCampus?.campusId,
    campusName: initialCampus?.campusName,
  });

  const [suggestedHandles, setSuggestedHandles] = useState<string[]>([]);
  const [handle, setHandle] = useState("");
  const [proposedDomain, setProposedDomain] = useState("");
  const [fallbackNote, setFallbackNote] = useState("");
  const [idCardFile, setIdCardFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) setError(GOOGLE_ERRORS[code] ?? GOOGLE_ERRORS.google_failed ?? null);
  }, []);

  useEffect(() => {
    apiFetch<{ enabled: boolean }>("/auth/google/status")
      .then((res) => setGoogleEnabled(res.enabled))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const atIdx = email.indexOf("@");
    if (atIdx < 1) {
      setDomainHint(null);
      return;
    }
    const domain = email.slice(atIdx + 1).trim();
    if (!domain.includes(".")) {
      setDomainHint(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{
          matched: boolean;
          blocked: boolean;
          reason?: string;
          campus: CampusSummary | null;
        }>(`/campuses/domain-check?domain=${encodeURIComponent(domain)}`);
        setDomainHint(res);
      } catch {
        setDomainHint(null);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [email]);

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        campusId: string;
        campusName: string;
        devCode?: string;
      }>("/auth/otp/send", {
        method: "POST",
        body: JSON.stringify({
          email,
          campusId: initialCampus?.campusId,
        }),
      });
      setResolvedCampus({ campusId: res.campusId, campusName: res.campusName });
      setDevCodeHint(res.devCode ?? null);
      setStep("otp");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        needsHandle: boolean;
        suggestedHandles: string[];
      }>("/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({
          email,
          code,
          campusId: resolvedCampus.campusId,
        }),
      });
      if (res.needsHandle) {
        setSuggestedHandles(res.suggestedHandles);
        setHandle(res.suggestedHandles[0] ?? "");
        setStep("handle");
      } else {
        await onVerified();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveHandle(chosen: string | null) {
    setError(null);
    setLoading(true);
    try {
      await apiFetch("/auth/handle", {
        method: "POST",
        body: JSON.stringify({ handle: chosen }),
      });
      await onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save handle.");
    } finally {
      setLoading(false);
    }
  }

  async function submitFallback(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const targetCampusId =
      resolvedCampus.campusId ?? domainHint?.campus?.id ?? "01937f54-1000-7000-8000-000000000001";

    setLoading(true);
    try {
      if (fallbackTab === "domain") {
        const res = await apiFetch<{ requestId: string }>("/auth/verification/domain", {
          method: "POST",
          body: JSON.stringify({
            campusId: targetCampusId,
            domain: proposedDomain.trim(),
          }),
        });
        setInfo(
          `Domain proposal submitted (${res.requestId.slice(0, 8)}). Auto-activates after admin review or 3 OTP verifications.`,
        );
      } else if (fallbackTab === "id_card") {
        if (!idCardFile) {
          setError("Select a photo of your student ID card.");
          return;
        }
        const compressed = await compressImageInWorker(idCardFile);
        const slot = await apiFetch<{ key: string; putUrl: string }>("/media/verify-upload", {
          method: "POST",
        });
        await uploadBlobWithRetry({ url: slot.putUrl, blob: compressed.blob });
        const res = await apiFetch<{ requestId: string }>("/auth/verification/id-card", {
          method: "POST",
          body: JSON.stringify({
            campusId: targetCampusId,
            evidenceKey: slot.key,
            note: fallbackNote.trim() || undefined,
          }),
        });
        setInfo(
          `ID card uploaded to private queue (${res.requestId.slice(0, 8)}). Evidence is deleted immediately after review.`,
        );
      } else {
        const res = await apiFetch<{ requestId: string }>("/auth/verification/vouch", {
          method: "POST",
          body: JSON.stringify({
            campusId: targetCampusId,
            note: fallbackNote.trim() || undefined,
          }),
        });
        setInfo(
          `Vouch request created! Share request ID ${res.requestId} with 2 verified students from your campus.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification request failed.");
    } finally {
      setLoading(false);
    }
  }

  const card = (
    <div className="w-full max-w-md rounded-2xl border border-[#e7e7e5] bg-white p-6 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono-label text-[11px] font-medium text-[#E8262B]">
            Verify once · stay anonymous
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-[#0d0d0d]">
            {resolvedCampus.campusName ? `Join ${resolvedCampus.campusName}` : "Verify your campus"}
          </h2>
        </div>
        {!embedded && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
          >
            <FiX className="size-5" />
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      {info && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {info}
        </div>
      )}

      {step === "email" && (
        <form onSubmit={handleSendOtp} className="mt-5 space-y-4">
          {googleEnabled && (
            <>
              <a
                href={`${getApiBaseUrl()}/auth/google/start`}
                onClick={() => setGoogleOpening(true)}
                aria-busy={googleOpening}
                className="group relative flex w-full items-center gap-3 overflow-hidden rounded-xl bg-[#0d0d0d] p-1.5 pr-4 text-white transition-transform duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8262B] active:scale-[0.98]"
              >
                {/* Pixel dot texture, like the landing's red page. */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-[radial-gradient(circle,rgb(255_255_255/0.16)_0_1px,transparent_1.4px)] bg-size-[8px_8px]"
                />
                {/* Brand red wipes in from the left on hover. */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 origin-left scale-x-0 bg-[#E8262B] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
                />
                <span className="relative grid size-10 shrink-0 place-items-center rounded-lg bg-white">
                  <FcGoogle className="size-5" />
                </span>
                <span className="relative min-w-0 flex-1 text-left">
                  <span className="block text-sm font-semibold">
                    {googleOpening ? "Opening Google..." : "Continue with Google"}
                  </span>
                  <span className="font-mono-label block text-[10px] text-white/55 transition-colors group-hover:text-white/85">
                    College Workspace account
                  </span>
                </span>
                <FiArrowRight className="relative size-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1" />
              </a>

              <div className="flex items-center gap-3 text-[11px] text-[#6f6f6f]">
                <span className="h-px flex-1 bg-[#e7e7e5]" />
                or use your college email
                <span className="h-px flex-1 bg-[#e7e7e5]" />
              </div>
            </>
          )}

          <div>
            <label htmlFor="join-email" className="block text-xs font-medium text-[#0d0d0d]">
              College email address
            </label>
            <div className="relative mt-1.5">
              <FiMail className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#6f6f6f]" />
              <input
                id="join-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@iitd.ac.in or you@rishihood.edu.in"
                className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] py-2.5 pr-3 pl-9 text-sm text-[#0d0d0d] placeholder:text-[#6f6f6f] focus:border-[#E8262B] focus:bg-white focus:outline-none"
              />
            </div>

            {domainHint && (
              <div className="mt-2 text-xs">
                {domainHint.blocked ? (
                  <p className="text-red-600">{domainHint.reason}</p>
                ) : domainHint.matched && domainHint.campus ? (
                  <p className="inline-flex items-center gap-1.5 text-emerald-700">
                    <FiCheckCircle className="size-3.5" />
                    Recognized {domainHint.campus.shortName ?? domainHint.campus.name} email
                  </p>
                ) : (
                  <p className="text-[#6f6f6f]">
                    We don&apos;t know this domain yet.{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setProposedDomain(email.split("@")[1] ?? "");
                        setStep("fallback");
                      }}
                      className="font-medium text-[#E8262B] underline"
                    >
                      Propose domain / ID card / Vouch
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>

          <Button
            type="submit"
            disabled={loading || Boolean(domainHint?.blocked)}
            className="w-full"
          >
            {loading ? "Sending 6-digit code..." : "Send 6-digit verification code"}
          </Button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => setStep("fallback")}
              className="text-xs text-[#6f6f6f] underline hover:text-[#0d0d0d]"
            >
              No college email? Verify via ID card, domain proposal, or 2-student vouch
            </button>
          </div>

          <p className="flex items-start gap-2 rounded-lg bg-[#f6f6f4] p-3 text-[11px] leading-relaxed text-[#6f6f6f]">
            <FiShield className="mt-0.5 size-4 shrink-0 text-[#E8262B]" />
            <span>
              Your email is hashed in memory with a server pepper and never stored in plain text.
              Public posts show a thread alias like &ldquo;Blue Lantern 7&rdquo;.
            </span>
          </p>
        </form>
      )}

      {step === "otp" && (
        <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
          <p className="text-xs text-[#6f6f6f]">
            Enter the 6-digit code sent to <strong className="text-[#0d0d0d]">{email}</strong>.
            (Locally check Mailpit at{" "}
            <a href="http://localhost:8025" target="_blank" rel="noreferrer" className="underline">
              localhost:8025
            </a>
            )
          </p>

          {devCodeHint && (
            <p className="rounded-md bg-amber-50 px-3 py-2 font-mono text-xs text-amber-800">
              Dev code: <strong>{devCodeHint}</strong>
            </p>
          )}

          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] py-3 text-center font-mono text-2xl tracking-[0.4em] text-[#0d0d0d] focus:border-[#E8262B] focus:bg-white focus:outline-none"
          />

          <Button type="submit" disabled={loading || code.length !== 6} className="w-full">
            {loading ? "Verifying..." : "Verify & continue"}
          </Button>

          <button
            type="button"
            onClick={() => setStep("email")}
            className="w-full text-center text-xs text-[#6f6f6f] hover:text-[#0d0d0d]"
          >
            Use a different email
          </button>
        </form>
      )}

      {step === "handle" && (
        <div className="mt-5 space-y-4">
          <p className="text-xs text-[#6f6f6f]">
            Pick an optional public handle (3–20 chars, letters/numbers/_) or skip to post strictly
            under per-thread aliases.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {suggestedHandles.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setHandle(s)}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs ${
                  handle === s
                    ? "border-[#E8262B] bg-red-50 text-[#E8262B]"
                    : "border-[#e7e7e5] text-[#6f6f6f] hover:border-[#0d0d0d]"
                }`}
              >
                @{s}
              </button>
            ))}
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch<{ handles: string[] }>("/auth/handle/suggest");
                setSuggestedHandles(res.handles);
                if (res.handles[0]) setHandle(res.handles[0]);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#e7e7e5] px-2 py-1 text-xs text-[#6f6f6f] hover:text-[#0d0d0d]"
            >
              <FiRefreshCw className="size-3" /> Reroll
            </button>
          </div>

          <input
            type="text"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            maxLength={20}
            placeholder="blue_lantern_7"
            className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2.5 font-mono text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
          />

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() => handleSaveHandle(null)}
              className="flex-1"
            >
              Skip (alias only)
            </Button>
            <Button
              type="button"
              disabled={loading || handle.trim().length < 3}
              onClick={() => handleSaveHandle(handle.trim())}
              className="flex-1"
            >
              Save @{handle.trim() || "handle"}
            </Button>
          </div>
        </div>
      )}

      {step === "fallback" && (
        <form onSubmit={submitFallback} className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] p-1 text-xs">
            <button
              type="button"
              onClick={() => setFallbackTab("domain")}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
                fallbackTab === "domain" ? "bg-white text-[#0d0d0d]" : "text-[#6f6f6f]"
              }`}
            >
              <FiGlobe className="size-3.5" /> Domain
            </button>
            <button
              type="button"
              onClick={() => setFallbackTab("id_card")}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
                fallbackTab === "id_card" ? "bg-white text-[#0d0d0d]" : "text-[#6f6f6f]"
              }`}
            >
              <FiCreditCard className="size-3.5" /> ID Card
            </button>
            <button
              type="button"
              onClick={() => setFallbackTab("vouch")}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 font-medium ${
                fallbackTab === "vouch" ? "bg-white text-[#0d0d0d]" : "text-[#6f6f6f]"
              }`}
            >
              <FiUsers className="size-3.5" /> Vouch
            </button>
          </div>

          {fallbackTab === "domain" && (
            <input
              required
              value={proposedDomain}
              onChange={(e) => setProposedDomain(e.target.value)}
              placeholder="Official college domain (e.g. cs.iitd.ac.in)"
              className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] px-3 py-2 text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
            />
          )}

          {fallbackTab === "id_card" && (
            <div className="space-y-2">
              <input
                type="file"
                accept="image/*"
                required
                onChange={(e) => setIdCardFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] p-2 text-xs"
              />
              <p className="text-[11px] text-[#6f6f6f]">
                EXIF stripped in browser. Stored in private bucket and deleted upon mod decision.
              </p>
            </div>
          )}

          {fallbackTab !== "domain" && (
            <textarea
              rows={2}
              value={fallbackNote}
              onChange={(e) => setFallbackNote(e.target.value)}
              placeholder={
                fallbackTab === "vouch"
                  ? "Batch / hostel note for the 2 verified students vouching for you"
                  : "Optional note (mask roll number if preferred)"
              }
              className="w-full rounded-lg border border-[#d6d6d3] bg-[#f6f6f4] p-3 text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
            />
          )}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep("email")}
              className="flex-1"
            >
              Back
            </Button>
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? "Submitting..." : "Submit"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );

  if (embedded) return card;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      {card}
    </div>
  );
}
