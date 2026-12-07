"use client";

import type { CommentDto, PostCardDto } from "@bbhub/contracts";
import { Button } from "@bbhub/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { FiArrowLeft, FiCornerDownRight } from "react-icons/fi";
import { useAuth } from "@/components/auth-context";
import { PostCard } from "@/components/post-card";
import { ReportButton } from "@/components/report-button";
import { apiFetch, timeAgo } from "@/lib/api";

export default function PostThreadPage() {
  const { campus: slug, postId } = useParams<{
    campus: string;
    postId: string;
  }>();
  const { me, openJoinModal } = useAuth();
  const [post, setPost] = useState<PostCardDto | null>(null);
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [issueUpdates, setIssueUpdates] = useState<
    Array<{ id: string; status: string; note: string; createdAt: string }>
  >([]);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [asHandle, setAsHandle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{
        post: PostCardDto;
        comments: CommentDto[];
        issueUpdates: Array<{
          id: string;
          status: string;
          note: string;
          createdAt: string;
        }>;
      }>(`/posts/${encodeURIComponent(postId)}`);
      setPost(res.post);
      setComments(res.comments);
      setIssueUpdates(res.issueUpdates);
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitReply(e: React.FormEvent) {
    e.preventDefault();
    if (!post) return;
    if (!me?.authenticated) {
      openJoinModal({
        campusId: post.campusId,
        campusName: post.campusName,
        campusSlug: post.campusSlug,
      });
      return;
    }
    if (sending || !body.trim()) return;
    setError(null);
    setSending(true);
    try {
      const res = await apiFetch<{ comment: CommentDto & { status: string } }>("/comments", {
        method: "POST",
        body: JSON.stringify({
          postId: post.id,
          parentId: replyTo,
          asHandle,
          body,
        }),
      });
      setBody("");
      setReplyTo(null);
      // Show the reply straight away, under its parent, without reloading the thread.
      if (res.comment.status === "visible") {
        setComments((prev) => {
          if (!res.comment.parentId) return [...prev, res.comment];
          const parentIdx = prev.findIndex((c) => c.id === res.comment.parentId);
          if (parentIdx < 0) return [...prev, res.comment];
          let insertAt = parentIdx + 1;
          while (
            insertAt < prev.length &&
            (prev[insertAt]?.depth ?? 0) > (prev[parentIdx]?.depth ?? 0)
          ) {
            insertAt++;
          }
          return [...prev.slice(0, insertAt), res.comment, ...prev.slice(insertAt)];
        });
        setPost((prev) => (prev ? { ...prev, commentCount: prev.commentCount + 1 } : prev));
      } else {
        setError("Your reply is held for a quick safety review.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reply.");
    } finally {
      setSending(false);
    }
  }

  if (loading) return <p className="text-sm text-[#6f6f6f]">Loading thread...</p>;
  if (!post) return <p className="text-sm text-[#6f6f6f]">Post not found.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link
        href={`/c/${slug}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6f6f6f] hover:text-[#0d0d0d]"
      >
        <FiArrowLeft className="size-3.5" /> Back to {post.campusName}
      </Link>

      <PostCard post={post} full isFirst initialVote={me?.votes[post.id] ?? 0} />

      {issueUpdates.length > 0 && (
        <div className="rounded-xl border border-[#e7e7e5] bg-white p-4">
          <h3 className="font-mono-label text-[11px] text-[#E8262B]">Issue Status Timeline</h3>
          <ul className="mt-2 space-y-2 text-xs">
            {issueUpdates.map((u) => (
              <li key={u.id} className="flex items-start gap-2">
                <span className="rounded bg-[#f6f6f4] px-2 py-0.5 font-mono uppercase text-[#0d0d0d]">
                  {u.status}
                </span>
                <span className="text-[#262626]">{u.note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={submitReply} className="rounded-xl border border-[#e7e7e5] bg-white p-4">
        <div className="flex items-center justify-between pb-2">
          <span className="text-xs font-medium text-[#6f6f6f]">
            {replyTo ? "Replying to comment" : "Add anonymous reply (alias assigned per thread)"}
          </span>
          {me?.user?.handle && (
            <label className="flex items-center gap-1.5 text-xs text-[#6f6f6f]">
              <input
                type="checkbox"
                checked={asHandle}
                onChange={(e) => setAsHandle(e.target.checked)}
                className="accent-[#E8262B]"
              />
              Reply as @{me.user.handle}
            </label>
          )}
        </div>
        {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
        <textarea
          rows={2}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Say something back..."
          className="w-full rounded-lg border border-[#e7e7e5] bg-[#f6f6f4] p-3 text-sm focus:border-[#E8262B] focus:bg-white focus:outline-none"
        />
        <div className="mt-2 flex items-center justify-end gap-2">
          {replyTo && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setReplyTo(null)}>
              Cancel nested reply
            </Button>
          )}
          <Button type="submit" size="sm" disabled={sending}>
            {me?.authenticated ? (sending ? "Replying..." : "Reply") : "Verify & Reply"}
          </Button>
        </div>
      </form>

      <div className="space-y-2.5">
        {comments.map((cm) => (
          <div
            key={cm.id}
            style={{ marginLeft: `${cm.depth * 20}px` }}
            className="rounded-xl border border-[#e7e7e5] bg-white p-3.5"
          >
            <div className="flex items-center gap-2 text-xs text-[#6f6f6f]">
              <span className="font-pixelify text-[13px] font-bold tracking-wide text-[#0d0d0d]">
                {cm.authorLabel}
              </span>
              {cm.isOp && (
                <span className="rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#E8262B]">
                  OP
                </span>
              )}
              <span>· {timeAgo(cm.createdAt)}</span>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[#262626]">{cm.body}</p>
            <div className="mt-2 flex items-center gap-4">
              {cm.depth < 2 && (
                <button
                  type="button"
                  onClick={() => setReplyTo(cm.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6f6f6f] hover:text-[#E8262B]"
                >
                  <FiCornerDownRight className="size-3" /> Reply
                </button>
              )}
              {post && (
                <ReportButton
                  targetType="comment"
                  targetId={cm.id}
                  campus={{ id: post.campusId, name: post.campusName, slug: post.campusSlug }}
                  variant="comment"
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
