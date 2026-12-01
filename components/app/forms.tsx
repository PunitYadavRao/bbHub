"use client";

import { SendHorizontal } from "lucide-react";
import { useActionState, useState } from "react";
import { addReply, createPost, type FormState } from "@/app/(app)/actions";
import { BOARDS } from "@/lib/boards";

export function ComposeForm({ initialBoard }: { initialBoard: string }) {
  const [state, action, pending] = useActionState(createPost, {} as FormState);
  // Controlled, so a rejected post keeps what was typed (React resets forms after an action).
  const [board, setBoard] = useState(initialBoard);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  return (
    <form action={action} className="fields">
      <input type="hidden" name="board" value={board} />
      <fieldset>
        <legend className="mono label">Board</legend>
        <div className="chips">
          {BOARDS.map((option) => (
            <button key={option.id} type="button" aria-pressed={board === option.id} onClick={() => setBoard(option.id)} className="chip">
              {option.name}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="title" className="mono label">Title</label>
        <input id="title" name="title" required minLength={3} maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What’s on your mind?" className="field" />
      </div>
      <div>
        <label htmlFor="body" className="mono label">Details (optional)</label>
        <textarea id="body" name="body" rows={7} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Say more" className="field" />
      </div>
      {state.error && (
        <p role="alert" className="error">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-dark w-full">
        {pending ? "Posting…" : "Post to the bench"}
      </button>
      <p className="fine text-center">Posted under your username, never your email.</p>
    </form>
  );
}

export function ReplyForm({ postId, isAuthor }: { postId: string; isAuthor: boolean }) {
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const next = await addReply(postId, previous, form);
    if (next.sent) setBody("");
    return next;
  }, {} as FormState);

  return (
    <form action={action} className="my-6">
      <label htmlFor="reply" className="mono label">Add a reply</label>
      <div className="flex items-end gap-2">
        <textarea id="reply" name="body" required rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Say something" className="field" />
        <button type="submit" disabled={pending} aria-label="Send reply" className="btn btn-dark size-12 shrink-0 !p-0">
          <SendHorizontal className="size-4" />
        </button>
      </div>
      <p className={`fine mt-2 ${state.error ? "!text-danger" : ""}`} aria-live="polite">
        {state.error ?? (isAuthor ? "You reply as the poster." : "You reply under an alias made for this thread.")}
      </p>
    </form>
  );
}
