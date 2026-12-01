"use client";

import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { FaGoogle } from "react-icons/fa";
import { RiArrowLeftLine, RiLock2Line, RiLogoutBoxLine, RiShieldCheckLine } from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { API_BASE, adminApi } from "@/lib/api";

function SegmentedOTPInput({
  value,
  onChange,
  length = 6,
}: {
  value: string;
  onChange: (val: string) => void;
  length?: number;
}) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const val = e.target.value;
    if (val && !/^\d+$/.test(val)) return;

    const chars = value.split("");
    chars[index] = val.slice(-1);
    const combined = chars.join("").slice(0, length);
    onChange(combined);

    if (val && index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === "Backspace" && !value[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const data = e.clipboardData.getData("text").trim().slice(0, length);
    if (/^\d+$/.test(data)) {
      onChange(data);
      const targetIndex = Math.min(data.length, length - 1);
      inputRefs.current[targetIndex]?.focus();
    }
  };

  return (
    <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }} onPaste={handlePaste}>
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => {
            inputRefs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[i] || ""}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          aria-label={`Verification digit ${i + 1}`}
          style={{
            width: 44,
            height: 44,
            backgroundColor: "#FFFFFF",
            border: "1px solid #D1D5DB",
            borderRadius: 6,
            textAlign: "center",
            fontSize: 18,
            fontWeight: 700,
            color: "#111827",
            outline: "none",
            transition: "border-color 0.2s ease",
          }}
          onFocus={(e) => {
            e.target.style.borderColor = "#111827";
          }}
          onBlur={(e) => {
            e.target.style.borderColor = "#D1D5DB";
          }}
        />
      ))}
    </div>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const { user, hasAdminAccess, refreshSession, signOut } = useAdmin();

  const [email, setEmail] = useState("");
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [campusName, setCampusName] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hasAdminAccess) {
      router.replace("/");
    }
  }, [hasAdminAccess, router]);

  useEffect(() => {
    adminApi<{ enabled: boolean }>("/auth/google/status")
      .then((res) => setGoogleEnabled(res.enabled))
      .catch(() => {});
  }, []);

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await adminApi<{
        ok: boolean;
        campusName: string;
        devCode?: string;
      }>("/auth/otp/send", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setCampusName(res.campusName);
      setDevCode(res.devCode ?? null);
      setOtpStep(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await adminApi("/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ email, code: otpCode }),
      });
      await refreshSession();
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#FFFFFF",
        backgroundImage: "none",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
        color: "#111827",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 340,
          padding: 20,
          textAlign: "center",
        }}
      >
        {/* Logo Mark */}
        <div
          style={{
            width: 84,
            height: 84,
            margin: "0 auto 20px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <img
            src="/icon.svg"
            alt="BBHub Admin"
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              filter: "drop-shadow(0px 8px 16px rgba(0, 0, 0, 0.08))",
            }}
          />
        </div>

        <h1
          style={{
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            marginBottom: 12,
            color: "#111827",
          }}
        >
          BBHUB GLOBAL
        </h1>

        <div
          style={{
            width: 32,
            height: 1,
            backgroundColor: "#E5E7EB",
            margin: "0 auto 12px",
          }}
        />

        <div style={{ marginBottom: 28 }}>
          <p
            style={{
              fontSize: 10,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: "#6B7280",
              fontWeight: 600,
              margin: 0,
            }}
          >
            OPERATIONS OS · ADMIN PORTAL
          </p>
          <p
            style={{
              fontSize: 9,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#9CA3AF",
              marginTop: 4,
              marginBottom: 0,
            }}
          >
            CLOUDFLARE ACCESS + ROLE GATED
          </p>
        </div>

        {/* Signed in as non-admin notice */}
        {user && !hasAdminAccess ? (
          <div
            style={{
              border: "1px solid #FECACA",
              background: "#FEF2F2",
              borderRadius: 10,
              padding: 16,
              textAlign: "left",
              marginBottom: 16,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#B91C1C" }}>
              <RiLock2Line size={16} />
              <span style={{ fontSize: 13, fontWeight: 700 }}>Admin Role Required</span>
            </div>
            <p style={{ fontSize: 12, color: "#7F1D1D", marginTop: 6, marginBottom: 12 }}>
              Signed in as{" "}
              <span className="font-mono">{user.handle ? `@${user.handle}` : user.id}</span> with
              role <span className="font-mono">{user.role}</span>. Access requires{" "}
              <span className="font-mono">campus_mod</span>,{" "}
              <span className="font-mono">data_editor</span>,{" "}
              <span className="font-mono">staff</span>, or{" "}
              <span className="font-mono">super_admin</span>.
            </p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="kr-btn kr-btn-danger"
              style={{ width: "100%" }}
            >
              <RiLogoutBoxLine size={15} />
              Sign Out & Switch Account
            </button>
          </div>
        ) : !otpStep ? (
          <form
            onSubmit={sendOtp}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              textAlign: "left",
            }}
          >
            <div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Staff or campus mod email"
                style={{
                  width: "100%",
                  height: 38,
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #D1D5DB",
                  borderRadius: 6,
                  padding: "0 12px",
                  color: "#111827",
                  fontSize: 13,
                  outline: "none",
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = "#111827";
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = "#D1D5DB";
                }}
              />
            </div>

            {error && (
              <div style={{ fontSize: 12, color: "#B91C1C", textAlign: "center" }}>{error}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                height: 38,
                backgroundColor: "#111827",
                color: "#FFFFFF",
                border: "none",
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
                transition: "background-color 0.15s ease",
              }}
            >
              {loading ? "Sending 6-digit code…" : "Continue with Email"}
            </button>

            {googleEnabled && (
              <>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    margin: "4px 0",
                    color: "#9CA3AF",
                    fontSize: 11,
                  }}
                >
                  <div style={{ flex: 1, height: 1, background: "#E5E7EB" }} />
                  <span>OR</span>
                  <div style={{ flex: 1, height: 1, background: "#E5E7EB" }} />
                </div>
                <a
                  href={`${API_BASE}/auth/google/start`}
                  className="kr-btn"
                  style={{ width: "100%", height: 38, textDecoration: "none" }}
                >
                  <FaGoogle size={13} />
                  Continue with Google Workspace
                </a>
              </>
            )}

            <p
              style={{
                fontSize: 11,
                color: "#9CA3AF",
                textAlign: "center",
                marginTop: 8,
                lineHeight: 1.4,
              }}
            >
              Emails are HMAC-hashed in memory and never stored in plaintext.
            </p>
          </form>
        ) : (
          <form
            onSubmit={verifyOtp}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              textAlign: "left",
            }}
          >
            <div>
              <p
                style={{
                  fontSize: 12,
                  color: "#6B7280",
                  marginBottom: 10,
                  textAlign: "center",
                }}
              >
                Enter the 6-digit code sent to <strong style={{ color: "#111827" }}>{email}</strong>
                {campusName ? ` (${campusName})` : ""}.
              </p>

              <SegmentedOTPInput value={otpCode} onChange={setOtpCode} />
            </div>

            {devCode && (
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#F0FDF4",
                  border: "1px solid #BBF7D0",
                  fontSize: 11,
                  color: "#15803D",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <RiShieldCheckLine size={14} />
                <span>
                  Dev OTP: <strong className="font-mono">{devCode}</strong>
                </span>
              </div>
            )}

            {error && (
              <div style={{ fontSize: 12, color: "#B91C1C", textAlign: "center" }}>{error}</div>
            )}

            <button
              type="submit"
              disabled={loading || otpCode.length < 6}
              style={{
                height: 38,
                backgroundColor: "#111827",
                color: "#FFFFFF",
                border: "none",
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: loading || otpCode.length < 6 ? "not-allowed" : "pointer",
                opacity: loading || otpCode.length < 6 ? 0.65 : 1,
              }}
            >
              {loading ? "Verifying…" : "Verify & Continue"}
            </button>

            <button
              type="button"
              onClick={() => {
                setOtpStep(false);
                setOtpCode("");
                setDevCode(null);
                setError(null);
              }}
              style={{
                background: "none",
                border: "none",
                color: "#6B7280",
                fontSize: 12,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <RiArrowLeftLine size={13} /> Back to Email
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
