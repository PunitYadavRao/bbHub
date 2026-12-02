"use client";

import { compressImageInWorker, uploadBlobWithRetry } from "@bbhub/media";
import { Button } from "@bbhub/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiBarChart2, FiImage, FiSend, FiX } from "react-icons/fi";
import { apiFetch } from "@/lib/api";
import { useAuth } from "./auth-context";

type Props = {
  campusId: string;
  campusName: string;
  campusSlug: string;
  defaultModuleKey?: string;
  defaultKind?: "text" | "issue" | "drop_answer";
  onPosted?: () => void;
};

type UploadedPhoto = {
  uploadId: string;
  previewUrl: string;
  progress: number;
  uploading: boolean;
  controller: AbortController;
};

export function PostComposer({
  campusId,
  campusName,
  campusSlug,
  defaultModuleKey,
  defaultKind = "text",
  onPosted,
}: Props) {
  const { me, openJoinModal } = useAuth();
  const draftKey = `bbhub_draft_${campusId}`;
  const pendingActionKey = `bbhub_pending_post_${campusId}`;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [asHandle, setAsHandle] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bodyRef = useRef(body);
  bodyRef.current = body;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { title?: string; body?: string };
        if (parsed.title) setTitle(parsed.title);
        if (parsed.body) setBody(parsed.body);
      }
    } catch {}
  }, [draftKey]);

  useEffect(() => {
    try {
      if (title || body) {
        localStorage.setItem(draftKey, JSON.stringify({ title, body }));
      } else {
        localStorage.removeItem(draftKey);
      }
    } catch {}
  }, [draftKey, title, body]);

  const submitPost = useCallback(async () => {
    if (!bodyRef.current.trim()) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const validPoll = showPoll ? pollOptions.map((o) => o.trim()).filter(Boolean) : undefined;
      const kind =
        validPoll && validPoll.length >= 2 ? "poll" : photos.length > 0 ? "image" : defaultKind;

      const res = await apiFetch<{ ok: boolean; status: string }>("/posts", {
        method: "POST",
        body: JSON.stringify({
          campusId,
          kind,
          moduleKey: defaultModuleKey ?? null,
          asHandle,
          title: title.trim() || null,
          body: bodyRef.current.trim(),
          mediaIds: photos.filter((p) => !p.uploading).map((p) => p.uploadId),
          pollOptions: validPoll && validPoll.length >= 2 ? validPoll : undefined,
          idempotencyKey: `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        }),
      });

      setTitle("");
      setBody("");
      setPhotos([]);
      setShowPoll(false);
      setPollOptions(["", ""]);
      localStorage.removeItem(draftKey);
      localStorage.removeItem(pendingActionKey);
      setNotice(
        res.status === "held" ? "Post held for quick safety review." : "Posted to the bench!",
      );
      window.dispatchEvent(new CustomEvent("bbhub:post-created"));
      onPosted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post.");
    } finally {
      setSubmitting(false);
    }
  }, [
    asHandle,
    campusId,
    defaultKind,
    defaultModuleKey,
    draftKey,
    onPosted,
    pendingActionKey,
    photos,
    pollOptions,
    showPoll,
    title,
  ]);

  // Auto-post saved draft immediately after verification completes
  useEffect(() => {
    const onVerified = () => {
      try {
        if (localStorage.getItem(pendingActionKey) === "1" && bodyRef.current.trim()) {
          void submitPost();
        }
      } catch {}
    };
    window.addEventListener("bbhub:verified", onVerified);
    return () => window.removeEventListener("bbhub:verified", onVerified);
  }, [pendingActionKey, submitPost]);

  async function handlePickPhotos(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (!me?.authenticated) {
      openJoinModal({ campusId, campusName, campusSlug });
      return;
    }

    const picked = Array.from(files).slice(0, 4 - photos.length);
    for (const file of picked) {
      const previewUrl = URL.createObjectURL(file);
      const controller = new AbortController();
      try {
        const compressed = await compressImageInWorker(file);
        const { slots } = await apiFetch<{
          slots: Array<{ uploadId: string; putUrl: string }>;
        }>("/media/uploads", {
          method: "POST",
          body: JSON.stringify({
            files: [{ contentType: "image/webp", bytes: compressed.bytes }],
          }),
        });
        const slot = slots[0];
        if (!slot) throw new Error("No upload slot returned");

        setPhotos((prev) => [
          ...prev,
          {
            uploadId: slot.uploadId,
            previewUrl,
            progress: 0,
            uploading: true,
            controller,
          },
        ]);

        await uploadBlobWithRetry({
          url: slot.putUrl,
          blob: compressed.blob,
          signal: controller.signal,
          onProgress: (pct) => {
            setPhotos((prev) =>
              prev.map((p) => (p.uploadId === slot.uploadId ? { ...p, progress: pct } : p)),
            );
          },
        });

        setPhotos((prev) =>
          prev.map((p) =>
            p.uploadId === slot.uploadId ? { ...p, uploading: false, progress: 100 } : p,
          ),
        );
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          setError(err instanceof Error ? err.message : "Image upload failed.");
        }
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!me?.authenticated) {
      try {
        localStorage.setItem(pendingActionKey, "1");
      } catch {}
      openJoinModal({ campusId, campusName, campusSlug });
      return;
    }
    await submitPost();
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-[#e7e7e5] bg-white p-4">
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="font-mono-label text-[11px] text-[#6f6f6f]">Post to {campusName}</span>
        {me?.user?.handle && (
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#6f6f6f]">
            <input
              type="checkbox"
              checked={asHandle}
              onChange={(e) => setAsHandle(e.target.checked)}
              className="accent-[#E8262B]"
            />
            Post as @{me.user.handle}
          </label>
        )}
      </div>

      {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
      {notice && (
        <p className="mb-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>
      )}

      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Headline (optional)"
        maxLength={180}
        className="mb-2 w-full rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] px-3 py-2 text-sm font-medium text-[#0d0d0d] placeholder:text-[#6f6f6f] focus:border-[#E8262B] focus:bg-white focus:outline-none"
      />
      <textarea
        rows={3}
        required
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Spill the tea, ask seniors, or report a broken hostel cooler..."
        className="w-full rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] p-3 text-sm text-[#0d0d0d] placeholder:text-[#6f6f6f] focus:border-[#E8262B] focus:bg-white focus:outline-none"
      />

      {photos.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {photos.map((p) => (
            <div
              key={p.uploadId}
              className="relative size-20 overflow-hidden rounded-lg border border-[#e7e7e5]"
            >
              <img src={p.previewUrl} alt="" className="size-full object-cover" />
              {p.uploading && (
                <div className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-center font-mono text-[10px] text-white">
                  {p.progress}%
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  p.controller.abort();
                  setPhotos((prev) => prev.filter((x) => x.uploadId !== p.uploadId));
                }}
                className="absolute top-1 right-1 rounded-full bg-black/70 p-0.5 text-white"
              >
                <FiX className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showPoll && (
        <div className="mt-3 space-y-2 rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] p-3">
          {pollOptions.map((opt, idx) => (
            <input
              key={idx}
              type="text"
              value={opt}
              onChange={(e) =>
                setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
              }
              placeholder={`Option ${idx + 1}`}
              className="w-full rounded-md border border-[#d6d6d3] bg-white px-2.5 py-1.5 text-xs focus:border-[#E8262B] focus:outline-none"
            />
          ))}
          {pollOptions.length < 4 && (
            <button
              type="button"
              onClick={() => setPollOptions((prev) => [...prev, ""])}
              className="text-xs font-medium text-[#E8262B]"
            >
              + Add option
            </button>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#e7e7e5] px-2.5 py-1.5 text-xs text-[#6f6f6f] hover:border-[#0d0d0d] hover:text-[#0d0d0d]">
            <FiImage className="size-3.5" /> Photo
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handlePickPhotos(e.target.files)}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowPoll((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
              showPoll
                ? "border-[#E8262B] bg-red-50 text-[#E8262B]"
                : "border-[#e7e7e5] text-[#6f6f6f] hover:border-[#0d0d0d] hover:text-[#0d0d0d]"
            }`}
          >
            <FiBarChart2 className="size-3.5" /> Poll
          </button>
        </div>

        <Button type="submit" size="sm" disabled={submitting || photos.some((p) => p.uploading)}>
          <FiSend className="size-3.5" />
          {me?.authenticated ? (submitting ? "Posting..." : "Post") : "Verify & Post"}
        </Button>
      </div>
    </form>
  );
}
