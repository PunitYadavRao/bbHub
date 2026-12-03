"use client";

import { compressImageInWorker, uploadBlobWithRetry } from "@bbhub/media";
import { Button } from "@bbhub/ui";
import { useEffect, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { FiArrowRight, FiCreditCard, FiGlobe, FiShield, FiUsers, FiX } from "react-icons/fi";
import { apiFetch, getApiBaseUrl } from "@/lib/api";

/** Why the Google round trip sent the visitor back to /join (`?error=` from the API). */
const GOOGLE_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in didn't finish. Please try again.",
  google_cancelled: "Google sign-in was cancelled.",
  google_token_failed: "Google couldn't confirm your sign-in. Please try again.",
  college_email_required: "Use your college Google account, not a personal Gmail.",
  unknown_domain:
    "We don't recognise that college's Google domain yet. Propose your domain below, or verify another way.",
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

export function JoinModal({ initialCampus, onClose, embedded = false }: Props) {
  const [step, setStep] = useState<"google" | "fallback">("google");
  const [fallbackTab, setFallbackTab] = useState<"domain" | "id_card" | "vouch">("domain");
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);
  const [googleOpening, setGoogleOpening] = useState(false);
  const [resolvedCampus] = useState<{
    campusId?: string;
    campusName?: string;
  }>({
    campusId: initialCampus?.campusId,
    campusName: initialCampus?.campusName,
  });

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
      // Keep the button if the check itself fails: the start link reports its own errors.
      .catch(() => {});
  }, []);

  async function submitFallback(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const targetCampusId = resolvedCampus.campusId ?? "01937f54-1000-7000-8000-000000000001";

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

      {step === "google" && (
        <div className="mt-5 space-y-4">
          {googleEnabled === false ? (
            <p className="rounded-lg bg-[#f6f6f4] p-3 text-xs text-[#6f6f6f]">
              Google sign-in is unavailable right now. Please try again in a few minutes.
            </p>
          ) : (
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
          )}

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
              onClick={() => setStep("google")}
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
