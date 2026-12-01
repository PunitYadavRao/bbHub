"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect } from "react";
import { RiLock2Line, RiRefreshLine } from "react-icons/ri";
import { useAdmin } from "@/components/admin-context";
import { MobileShellProvider } from "@/components/layout/mobile-shell";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { loading, user, hasAdminAccess, authError, refreshSession } = useAdmin();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user && !authError) {
      router.replace("/login");
    }
  }, [loading, user, authError, router]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div
          className="kr-card"
          style={{
            padding: "20px 28px",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <img src="/icon.svg" alt="BBHub" style={{ width: 24, height: 24 }} />
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--admin-text-2)" }}>
            Loading BBHub Admin OS…
          </span>
        </div>
      </div>
    );
  }

  if (authError || !user || !hasAdminAccess) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <div className="kr-card" style={{ width: "min(420px, 100%)", padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "var(--admin-error-dim)",
                color: "var(--admin-error)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <RiLock2Line size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--admin-text)" }}>
                {authError ? "API Connection Issue" : "Admin Authentication Required"}
              </h2>
              <p style={{ margin: 0, fontSize: 12, color: "var(--admin-text-3)" }}>
                Cloudflare Access + Role Gated Console
              </p>
            </div>
          </div>

          <p style={{ fontSize: 13, color: "var(--admin-text-2)", marginBottom: 18 }}>
            {authError
              ? authError
              : user
                ? `Signed in as @${user.handle ?? "alias"} (role: ${user.role}). Staff or campus moderator privileges are required.`
                : "Sign in with an authorized staff or campus moderator account to access admin.bbhub.app."}
          </p>

          <div style={{ display: "flex", gap: 8 }}>
            <Link href="/login" className="kr-btn kr-btn-primary" style={{ flex: 1 }}>
              Go to Admin Sign In
            </Link>
            <button
              type="button"
              className="kr-btn"
              onClick={() => void refreshSession()}
              title="Retry connection"
            >
              <RiRefreshLine size={15} />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <MobileShellProvider>
      <div className="admin-shell">
        <Sidebar />
        <div className="admin-main">
          <Topbar />
          <main className="admin-content">{children}</main>
        </div>
      </div>
    </MobileShellProvider>
  );
}
