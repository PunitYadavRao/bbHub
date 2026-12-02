"use client";

import type { PostCardDto } from "@bbhub/contracts";
import { decodeThumbHashDataUrl } from "@bbhub/media";
import Link from "next/link";
import { useState } from "react";
import { FiArrowDown, FiArrowUp, FiFlag, FiMessageSquare, FiShare2 } from "react-icons/fi";
import { apiFetch, timeAgo } from "@/lib/api";
import { useAuth } from "./auth-context";

function SafeTextWithLinks({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="nofollow ugc noopener noreferrer"
            className="text-[#E8262B] underline break-all"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export function PostCard({
  post,
  initialVote = 0,
  isFirst = false,
  full = false,
}: {
  post: PostCardDto;
  initialVote?: number;
  isFirst?: boolean;
  full?: boolean;
}) {
  const { me, openJoinModal } = useAuth();
  const [score, setScore] = useState(post.score);
  const [myVote, setMyVote] = useState(initialVote);
  const [pollOptions, setPollOptions] = useState(post.pollOptions);
  const [reported, setReported] = useState(false);
  const [copied, setCopied] = useState(false);

  const href = `/c/${post.campusSlug}/p/${post.id}`;

  async function handleVote(nextVal: 1 | -1) {
    if (!me?.authenticated) {
      openJoinModal({
        campusId: post.campusId,
        campusName: post.campusName,
        campusSlug: post.campusSlug,
      });
      return;
    }
    const targetVal = myVote === nextVal ? 0 : nextVal;
    const prevVote = myVote;
    const prevScore = score;
    setMyVote(targetVal);
    setScore(score + (targetVal - prevVote));

    try {
      const res = await apiFetch<{ score: number; myVote: number }>("/votes", {
        method: "POST",
        body: JSON.stringify({
          targetType: "post",
          targetId: post.id,
          value: targetVal,
        }),
      });
      setScore(res.score);
      setMyVote(res.myVote);
    } catch (err) {
      setMyVote(prevVote);
      setScore(prevScore);
      alert(err instanceof Error ? err.message : "Could not vote.");
    }
  }

  async function handlePollVote(optionId: string) {
    if (!me?.authenticated) {
      openJoinModal({
        campusId: post.campusId,
        campusName: post.campusName,
        campusSlug: post.campusSlug,
      });
      return;
    }
    try {
      const res = await apiFetch<{
        pollOptions: NonNullable<PostCardDto["pollOptions"]>;
      }>(`/posts/${post.id}/poll-vote`, {
        method: "POST",
        body: JSON.stringify({ optionId }),
      });
      setPollOptions(res.pollOptions);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not vote in poll.");
    }
  }

  async function handleReport() {
    if (!me?.authenticated) {
      openJoinModal({
        campusId: post.campusId,
        campusName: post.campusName,
        campusSlug: post.campusSlug,
      });
      return;
    }
    try {
      await apiFetch("/reports", {
        method: "POST",
        body: JSON.stringify({
          targetType: "post",
          targetId: post.id,
          reason: "harassment",
        }),
      });
      setReported(true);
    } catch {
      setReported(true);
    }
  }

  const totalPollVotes = (pollOptions ?? []).reduce((sum, o) => sum + o.votes, 0);

  return (
    <article className="rounded-xl border border-[#e7e7e5] bg-white p-4 transition-colors hover:border-[#d6d6d3]">
      <div className="flex gap-3">
        <div className="flex flex-col items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => handleVote(1)}
            aria-label="Upvote"
            className={`rounded-md p-1.5 transition-colors ${
              myVote === 1
                ? "bg-red-50 text-[#E8262B]"
                : "text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
            }`}
          >
            <FiArrowUp className="size-4" />
          </button>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#0d0d0d]">
            {score}
          </span>
          <button
            type="button"
            onClick={() => handleVote(-1)}
            aria-label="Downvote"
            className={`rounded-md p-1.5 transition-colors ${
              myVote === -1
                ? "bg-zinc-100 text-[#0d0d0d]"
                : "text-[#6f6f6f] hover:bg-[#f6f6f4] hover:text-[#0d0d0d]"
            }`}
          >
            <FiArrowDown className="size-4" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6f6f6f]">
            <Link
              href={`/c/${post.campusSlug}`}
              className="rounded-md bg-[#f6f6f4] px-2 py-0.5 font-medium text-[#0d0d0d] hover:text-[#E8262B]"
            >
              {post.campusName}
            </Link>
            {post.moduleKey && (
              <Link
                href={`/c/${post.campusSlug}/m/${post.moduleKey}`}
                className="font-mono-label rounded-md border border-[#e7e7e5] px-1.5 py-0.5 text-[10px] text-[#E8262B]"
              >
                {post.moduleKey}
              </Link>
            )}
            <span>·</span>
            {post.asHandle ? (
              <Link
                href={`/u/${post.authorLabel.replace(/^@/, "")}`}
                className="font-mono font-medium text-[#0d0d0d] hover:text-[#E8262B]"
              >
                {post.authorLabel}
              </Link>
            ) : (
              <span className="font-medium text-[#0d0d0d]">{post.authorLabel}</span>
            )}
            <span>· {timeAgo(post.createdAt)}</span>
          </div>

          {post.title && (
            <h3 className="mt-1.5 text-base font-bold tracking-tight text-[#0d0d0d]">
              {full ? (
                post.title
              ) : (
                <Link href={href} className="hover:text-[#E8262B]">
                  {post.title}
                </Link>
              )}
            </h3>
          )}

          <p
            className={`mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#262626] ${full ? "" : "line-clamp-5"}`}
          >
            <SafeTextWithLinks text={post.body} />
          </p>

          {post.media.length > 0 && (
            <div
              className={`mt-3 grid gap-2 ${post.media.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}
            >
              {post.media.map((m) => {
                let placeholder: string | undefined;
                if (m.thumbhash) {
                  try {
                    placeholder = decodeThumbHashDataUrl(m.thumbhash);
                  } catch {
                    placeholder = undefined;
                  }
                }
                return (
                  <img
                    key={m.id}
                    src={m.url480}
                    srcSet={`${m.url480} 480w, ${m.url1080} 1080w`}
                    sizes="(max-width: 640px) 100vw, 540px"
                    alt=""
                    loading={isFirst ? "eager" : "lazy"}
                    decoding="async"
                    fetchPriority={isFirst ? "high" : "auto"}
                    style={
                      placeholder
                        ? {
                            backgroundImage: `url(${placeholder})`,
                            backgroundSize: "cover",
                          }
                        : undefined
                    }
                    className="max-h-96 w-full rounded-lg border border-[#e7e7e5] object-cover"
                  />
                );
              })}
            </div>
          )}

          {pollOptions && pollOptions.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {pollOptions.map((opt) => {
                const pct = totalPollVotes > 0 ? Math.round((opt.votes / totalPollVotes) * 100) : 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePollVote(opt.id)}
                    className="relative flex w-full items-center justify-between overflow-hidden rounded-lg border border-[#e7e7e5] px-3 py-2 text-left text-xs hover:border-[#0d0d0d]"
                  >
                    <span
                      style={{ width: `${pct}%` }}
                      className="pointer-events-none absolute inset-y-0 left-0 bg-[#f6f6f4]"
                    />
                    <span className="relative font-medium text-[#0d0d0d]">{opt.label}</span>
                    <span className="relative font-mono text-[#6f6f6f]">
                      {pct}% ({opt.votes})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex items-center gap-4 text-xs text-[#6f6f6f]">
            <Link href={href} className="inline-flex items-center gap-1.5 hover:text-[#0d0d0d]">
              <FiMessageSquare className="size-3.5" /> {post.commentCount} replies
            </Link>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}${href}`);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1.5 hover:text-[#0d0d0d]"
            >
              <FiShare2 className="size-3.5" /> {copied ? "Copied" : "Share"}
            </button>
            <button
              type="button"
              onClick={handleReport}
              disabled={reported}
              className="ml-auto inline-flex items-center gap-1 hover:text-[#E8262B] disabled:opacity-50"
            >
              <FiFlag className="size-3.5" /> {reported ? "Reported" : "Report"}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
