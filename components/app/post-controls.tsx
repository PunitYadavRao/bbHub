"use client";

import { ArrowBigDown, ArrowBigUp, Check, Flag, Share2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { deletePost, votePost } from "@/app/(app)/actions";

export function Vote({ postId, score, myVote }: { postId: string; score: number; myVote: number }) {
  const [, startTransition] = useTransition();
  const [state, setOptimistic] = useOptimistic({ score, myVote });

  function cast(direction: 1 | -1) {
    const next = state.myVote === direction ? 0 : direction;
    startTransition(async () => {
      setOptimistic({ myVote: next, score: state.score - state.myVote + next });
      await votePost(postId, next);
    });
  }

  return (
    <div className="vote" data-up={state.myVote === 1}>
      <button type="button" aria-label="Upvote" aria-pressed={state.myVote === 1} onClick={() => cast(1)} className={state.myVote === 1 ? "on" : ""}>
        <ArrowBigUp className={`size-5 ${state.myVote === 1 ? "fill-current" : ""}`} />
      </button>
      <span className="tabular-nums" aria-label={`Score ${state.score}`}>
        {state.score}
      </span>
      <button type="button" aria-label="Downvote" aria-pressed={state.myVote === -1} onClick={() => cast(-1)} className={state.myVote === -1 ? "on !text-foreground" : ""}>
        <ArrowBigDown className={`size-5 ${state.myVote === -1 ? "fill-current" : ""}`} />
      </button>
    </div>
  );
}

export function ShareButton({ path, title }: { path: string; title: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL(path, location.origin).href;
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Share sheet closed or clipboard blocked: nothing to do.
    }
  }

  return (
    <button type="button" onClick={share} className="act">
      {copied ? <Check className="size-4 text-success" /> : <Share2 className="size-4" />}
      {copied ? "Link copied" : "Share"}
    </button>
  );
}

/** Delete for your own post, report for everyone else's. */
export function PostAction({ postId, mine }: { postId: string; mine: boolean }) {
  const [pending, startTransition] = useTransition();
  return mine ? (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this post and its replies?")) startTransition(() => deletePost(postId));
      }}
      className="act"
    >
      <Trash2 className="size-4" /> {pending ? "Deleting…" : "Delete"}
    </button>
  ) : (
    <Link href="/grievance" className="act">
      <Flag className="size-4" /> Report
    </Link>
  );
}
