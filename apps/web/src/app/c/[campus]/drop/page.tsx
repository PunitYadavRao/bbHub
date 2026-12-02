"use client";

import type { CampusDetail, PostCardDto } from "@bbhub/contracts";
import { Button } from "@bbhub/ui";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FiClock } from "react-icons/fi";
import { GiCrown } from "react-icons/gi";
import { useAuth } from "@/components/auth-context";
import { CampusHeader } from "@/components/campus-header";
import { PostCard } from "@/components/post-card";
import { apiFetch, getApiBaseUrl } from "@/lib/api";

type DropItem = {
  id: string;
  campusId: string | null;
  question: string;
  opensAt: string;
  closesAt: string;
  crownPostId: string | null;
};

export default function CampusDropPage() {
  const { campus: slug } = useParams<{ campus: string }>();
  const { me, openJoinModal } = useAuth();
  const [campus, setCampus] = useState<CampusDetail | null>(null);
  const [campusDrop, setCampusDrop] = useState<DropItem | null>(null);
  const [globalDrop, setGlobalDrop] = useState<DropItem | null>(null);
  const [answers, setAnswers] = useState<PostCardDto[]>([]);
  const [body, setBody] = useState("");
  const [countdown, setCountdown] = useState("--:--:--");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [cRes, dRes] = await Promise.all([
      apiFetch<{ campus: CampusDetail }>(`/campuses/${encodeURIComponent(slug)}`),
      apiFetch<{
        campusDrop: DropItem | null;
        globalDrop: DropItem | null;
        answers: PostCardDto[];
      }>(`/drops/active?campusSlug=${encodeURIComponent(slug)}`),
    ]);
    setCampus(cRes.campus);
    setCampusDrop(dRes.campusDrop);
    setGlobalDrop(dRes.globalDrop);
    setAnswers(dRes.answers);
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  // Live 9 PM Drop WebSocket ticker via Cloudflare Durable Object
  useEffect(() => {
    if (!campusDrop?.id) return;
    let ws: WebSocket | null = null;
    try {
      const wsUrl = `${getApiBaseUrl().replace(/^http/, "ws")}/drops/${campusDrop.id}/ws`;
      ws = new WebSocket(wsUrl);
      ws.onmessage = () => {
        void load();
      };
    } catch {
      // Fallback gracefully when running without Durable Objects locally
    }
    return () => ws?.close();
  }, [campusDrop?.id, load]);

  useEffect(() => {
    const timer = setInterval(() => {
      const target = campusDrop ? new Date(campusDrop.closesAt).getTime() : Date.now() + 3600_000;
      const diff = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const h = String(Math.floor(diff / 3600)).padStart(2, "0");
      const m = String(Math.floor((diff % 3600) / 60)).padStart(2, "0");
      const s = String(diff % 60).padStart(2, "0");
      setCountdown(`${h}:${m}:${s}`);
    }, 1000);
    return () => clearInterval(timer);
  }, [campusDrop]);

  async function submitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!campus || !campusDrop) return;
    if (!me?.authenticated) {
      openJoinModal({
        campusId: campus.id,
        campusName: campus.name,
        campusSlug: campus.slug,
      });
      return;
    }
    setError(null);
    try {
      await apiFetch(`/drops/${campusDrop.id}/answer`, {
        method: "POST",
        body: JSON.stringify({ campusId: campus.id, body }),
      });
      setBody("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
    }
  }

  if (!campus) return <p className="text-sm text-[#6f6f6f]">Loading 9 PM Drop...</p>;

  const activeDrop = campusDrop ?? globalDrop;

  return (
    <div className="space-y-5">
      <CampusHeader campus={campus} activeTab="drop" />

      <div className="rounded-2xl border border-[#e7e7e5] bg-[#E8262B] p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="font-mono-label inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px]">
            <GiCrown className="size-4" /> Tonight&apos;s 9 PM Drop ({campus.tz})
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-sm">
            <FiClock className="size-4" /> Closes in {countdown}
          </span>
        </div>
        <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
          {activeDrop?.question ?? "Tonight's question drops at 9 PM local time."}
        </h2>
        {globalDrop && campusDrop && (
          <p className="mt-3 rounded-lg bg-black/15 px-3 py-2 text-xs">
            Weekly Global Drop: <strong>{globalDrop.question}</strong>
          </p>
        )}
      </div>

      {activeDrop && (
        <form onSubmit={submitAnswer} className="rounded-xl border border-[#e7e7e5] bg-white p-4">
          {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
          <textarea
            rows={2}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Drop your best anonymous answer for the 24-hour crown..."
            className="w-full rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] p-3 text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
          />
          <div className="mt-2 flex justify-end">
            <Button type="submit" size="sm">
              {me?.authenticated ? "Submit answer" : "Verify & Answer"}
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {answers.map((a, idx) => (
          <PostCard key={a.id} post={a} isFirst={idx === 0} initialVote={me?.votes[a.id] ?? 0} />
        ))}
      </div>
    </div>
  );
}
