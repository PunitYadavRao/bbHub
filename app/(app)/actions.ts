"use server";

import { randomUUID } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { comments, postVotes, posts, presetAvatars, user } from "@/db/schema";
import { BOARDS } from "@/lib/boards";
import { hasBlockedWord } from "@/lib/handle-rules";
import { requireStudent } from "@/lib/session";

export type FormState = { error?: string; sent?: number };

const WINDOW = sql`now() - interval '10 minutes'`;
const CLEAN = "Please keep it clean and try again.";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Queues one student's writes until commit, so parallel requests can't slip past a rate limit. */
const lockStudent = (tx: Tx, authorToken: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${authorToken}))`);

const postSchema = z.object({
  board: z.enum(BOARDS.map((board) => board.id)),
  title: z.string().trim().min(3, "Give it a title of at least 3 characters.").max(140),
  body: z.string().trim().max(2000),
});

export async function createPost(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireStudent();
  const parsed = postSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { board, title, body } = parsed.data;
  if (hasBlockedWord(`${title} ${body}`)) return { error: CLEAN };

  const id = randomUUID();
  const saved = await getDb().transaction(async (tx) => {
    await lockStudent(tx, me.authorToken);
    const recent = await tx.$count(
      posts,
      and(eq(posts.authorToken, me.authorToken), gt(posts.createdAt, WINDOW)),
    );
    if (recent >= 5) return false;

    await tx.insert(posts).values({
      id,
      collegeId: me.collegeId,
      authorToken: me.authorToken,
      tag: board,
      title,
      body: body || null,
    });
    // The poster's own upvote, matching the netVotes default of 1.
    await tx.insert(postVotes).values({ postId: id, authorToken: me.authorToken, value: 1 });
    return true;
  });
  if (!saved) return { error: "That’s a lot of posts. Try again in a few minutes." };
  redirect(`/p/${id}`);
}

/** The post, locked for the transaction, if it is visible to this college. */
const visiblePost = (postId: string, collegeId: string) =>
  and(eq(posts.id, postId), eq(posts.collegeId, collegeId), eq(posts.status, "published"));

export async function votePost(postId: string, value: number): Promise<void> {
  const me = await requireStudent();
  const vote = z.union([z.literal(-1), z.literal(0), z.literal(1)]).parse(value);
  const id = z.string().parse(postId);

  await getDb().transaction(async (tx) => {
    // The row lock makes concurrent votes recount one after another.
    const [post] = await tx
      .select({ id: posts.id })
      .from(posts)
      .where(visiblePost(id, me.collegeId))
      .for("update");
    if (!post) return;

    if (vote === 0) {
      await tx
        .delete(postVotes)
        .where(and(eq(postVotes.postId, id), eq(postVotes.authorToken, me.authorToken)));
    } else {
      await tx
        .insert(postVotes)
        .values({ postId: id, authorToken: me.authorToken, value: vote })
        .onConflictDoUpdate({
          target: [postVotes.postId, postVotes.authorToken],
          set: { value: vote },
        });
    }
    await tx
      .update(posts)
      .set({
        netVotes: sql`(select coalesce(sum(${postVotes.value}), 0) from ${postVotes} where ${postVotes.postId} = ${id})`,
      })
      .where(eq(posts.id, id));
  });
  refresh();
}

export async function addReply(postId: string, _: FormState, form: FormData): Promise<FormState> {
  const me = await requireStudent();
  const id = z.string().parse(postId);
  const parsed = z.string().trim().min(1).max(1000).safeParse(form.get("body"));
  if (!parsed.success) return { error: "Replies need 1 to 1000 characters." };
  if (hasBlockedWord(parsed.data)) return { error: CLEAN };

  const error = await getDb().transaction(async (tx) => {
    await lockStudent(tx, me.authorToken);
    const recent = await tx.$count(
      comments,
      and(eq(comments.authorToken, me.authorToken), gt(comments.createdAt, WINDOW)),
    );
    if (recent >= 20) return "Slow down a little. Try again in a few minutes.";

    const [post] = await tx
      .update(posts)
      .set({ replyCount: sql`${posts.replyCount} + 1` })
      .where(visiblePost(id, me.collegeId))
      .returning({ id: posts.id });
    if (!post) return "This post is gone.";
    await tx
      .insert(comments)
      .values({ id: randomUUID(), postId: id, authorToken: me.authorToken, body: parsed.data });
  });
  if (error) return { error };
  refresh();
  return { sent: Date.now() };
}

export async function deletePost(postId: string): Promise<void> {
  const me = await requireStudent();
  // Only the author's own row matches; votes and replies cascade.
  await getDb()
    .delete(posts)
    .where(and(eq(posts.id, z.string().parse(postId)), eq(posts.authorToken, me.authorToken)));
  redirect("/home");
}

export async function setAvatar(form: FormData): Promise<void> {
  const me = await requireStudent();
  const avatarId = z.string().parse(form.get("avatarId"));
  const db = getDb();
  const [avatar] = await db
    .select({ id: presetAvatars.id })
    .from(presetAvatars)
    .where(eq(presetAvatars.id, avatarId));
  if (!avatar) return;
  await db.update(user).set({ avatarId, updatedAt: new Date() }).where(eq(user.id, me.id));
  refresh();
}
