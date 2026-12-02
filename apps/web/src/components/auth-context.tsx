"use client";

import type { MeProfile } from "@bbhub/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { JoinModal } from "./join-modal";

type AuthCtx = {
  me: MeProfile | null;
  loading: boolean;
  refreshMe: (postIds?: string[]) => Promise<void>;
  openJoinModal: (opts?: { campusId?: string; campusName?: string; campusSlug?: string }) => void;
  closeJoinModal: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  const [me, setMe] = useState<MeProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalCampus, setModalCampus] = useState<{
    campusId?: string;
    campusName?: string;
    campusSlug?: string;
  }>({});

  const refreshMe = useCallback(async (postIds: string[] = []) => {
    try {
      const qs = postIds.length > 0 ? `?ids=${encodeURIComponent(postIds.join(","))}` : "";
      const data = await apiFetch<MeProfile>(`/me/state${qs}`);
      setMe(data);
    } catch {
      setMe({ authenticated: false, user: null, votes: {} });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const openJoinModal = useCallback(
    (
      opts: {
        campusId?: string;
        campusName?: string;
        campusSlug?: string;
      } = {},
    ) => {
      setModalCampus(opts);
      setModalOpen(true);
    },
    [],
  );

  const closeJoinModal = useCallback(() => setModalOpen(false), []);

  const logout = useCallback(async () => {
    await apiFetch("/auth/logout", { method: "POST" });
    await refreshMe();
  }, [refreshMe]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider
        value={{
          me,
          loading,
          refreshMe,
          openJoinModal,
          closeJoinModal,
          logout,
        }}
      >
        {children}
        {modalOpen && (
          <JoinModal
            initialCampus={modalCampus}
            onClose={() => setModalOpen(false)}
            onVerified={async () => {
              await refreshMe();
              setModalOpen(false);
              window.dispatchEvent(new CustomEvent("bbhub:verified"));
            }}
          />
        )}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
