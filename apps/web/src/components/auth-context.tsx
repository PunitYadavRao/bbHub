"use client";

import type { MeProfile } from "@bbhub/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { hintFromMe, readMemberHint, sameHint, writeMemberHint } from "@/lib/member-hint";
import { JoinModal } from "./join-modal";

type AuthCtx = {
  me: MeProfile | null;
  loading: boolean;
  refreshMe: (postIds?: string[]) => Promise<void>;
  /** Asks for this person's vote, poll answer and report on these posts (batched). */
  watchPosts: (postIds: string[]) => void;
  /** Records a change this person just made, so cards shown again later stay right. */
  notePost: (
    postId: string,
    change: { vote?: number; option?: string; reported?: boolean },
  ) => void;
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

  // Every post on screen, so a refresh (after sign-in, say) reloads the person's state for all.
  const watched = useRef(new Set<string>());
  const pending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Loads /me/state for these posts, 100 at a time. */
  const loadState = useCallback(async (ids: string[]) => {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    if (chunks.length === 0) chunks.push([]);
    const parts = await Promise.all(
      chunks.map((chunk) =>
        apiFetch<MeProfile>(
          `/me/state${chunk.length > 0 ? `?ids=${encodeURIComponent(chunk.join(","))}` : ""}`,
        ),
      ),
    );
    const first = parts[0]!;
    return {
      ...first,
      votes: Object.assign({}, ...parts.map((part) => part.votes)),
      polls: Object.assign({}, ...parts.map((part) => part.polls ?? {})),
      reported: parts.flatMap((part) => part.reported ?? []),
    } satisfies MeProfile;
  }, []);

  const refreshMe = useCallback(
    async (postIds: string[] = []) => {
      for (const id of postIds) watched.current.add(id);
      try {
        setMe(await loadState([...watched.current]));
      } catch {
        setMe({ authenticated: false, user: null, votes: {} });
      } finally {
        setLoading(false);
      }
    },
    [loadState],
  );

  const watchPosts = useCallback(
    (postIds: string[]) => {
      for (const id of postIds) {
        if (watched.current.has(id)) continue;
        watched.current.add(id);
        pending.current.add(id);
      }
      if (pending.current.size === 0 || timer.current) return;
      // Gather the posts that mount together into one request.
      timer.current = setTimeout(async () => {
        timer.current = null;
        const ids = [...pending.current];
        pending.current.clear();
        try {
          const next = await loadState(ids);
          setMe((prev) =>
            prev?.authenticated && next.authenticated
              ? {
                  ...next,
                  votes: { ...prev.votes, ...next.votes },
                  polls: { ...prev.polls, ...next.polls },
                  reported: [...new Set([...(prev.reported ?? []), ...(next.reported ?? [])])],
                }
              : next,
          );
        } catch {}
      }, 40);
    },
    [loadState],
  );

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  // Keep the web-domain layout hint in step with who the API says this is (lib/member-hint.ts).
  useEffect(() => {
    if (loading) return;
    const hint = hintFromMe(me);
    if (!sameHint(readMemberHint(), hint)) writeMemberHint(hint);
  }, [loading, me]);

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

  // After signing out, go to the landing page with a full load, so no signed-in state lingers.
  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } finally {
      writeMemberHint(null);
      window.location.assign("/");
    }
  }, []);

  const notePost = useCallback(
    (postId: string, change: { vote?: number; option?: string; reported?: boolean }) => {
      setMe((prev) => {
        if (!prev?.authenticated) return prev;
        const next = { ...prev };
        if (change.vote !== undefined) next.votes = { ...prev.votes, [postId]: change.vote };
        if (change.option !== undefined) next.polls = { ...prev.polls, [postId]: change.option };
        if (change.reported) next.reported = [...new Set([...(prev.reported ?? []), postId])];
        return next;
      });
    },
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider
        value={{
          me,
          loading,
          refreshMe,
          watchPosts,
          notePost,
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
