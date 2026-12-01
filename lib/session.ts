import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSessionCookie } from "better-auth/cookies";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { colleges, presetAvatars, user } from "@/db/schema";
import { getAuth } from "./auth";

export type CurrentUser = {
  id: string;
  username: string | null;
  avatarId: string | null;
  avatarUrl: string | null;
  avatarLabel: string | null;
  collegeId: string | null;
  onboardingCompleted: boolean;
  isBanned: boolean;
};

/**
 * Reads the session and loads the student's current row, so onboarding and ban
 * status are always fresh. Returns null when signed out. Never exposes email
 * or authorToken.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Read the request first: it marks the caller as dynamic before anything
  // touches the database, so builds never need DATABASE_URL.
  const requestHeaders = await headers();
  // No session cookie: signed out, no database round trip needed.
  if (!getSessionCookie(requestHeaders)) return null;

  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;

  const [row] = await getDb()
    .select({
      id: user.id,
      username: user.displayUsername,
      avatarId: user.avatarId,
      avatarUrl: presetAvatars.imageUrl,
      avatarLabel: presetAvatars.label,
      collegeId: user.collegeId,
      onboardingCompleted: user.onboardingCompleted,
      isBanned: user.isBanned,
    })
    .from(user)
    .leftJoin(presetAvatars, eq(user.avatarId, presetAvatars.id))
    .where(eq(user.id, session.user.id))
    .limit(1);

  return row ?? null;
}

export type Student = {
  id: string;
  username: string;
  avatarId: string | null;
  avatarUrl: string | null;
  collegeId: string;
  collegeName: string;
  joinedAt: Date;
  /** Server only: links this student to their posts. Never pass it to a client component. */
  authorToken: string;
};

/**
 * Gate for every signed-in page and server action: sends anyone else away.
 * Cached per request.
 */
export const requireStudent = cache(async (): Promise<Student> => {
  const me = await getCurrentUser();
  if (!me) redirect("/join");
  if (me.isBanned) redirect("/suspended");
  if (!me.onboardingCompleted || !me.username || !me.collegeId) redirect("/join");

  const [row] = await getDb()
    .select({ authorToken: user.authorToken, joinedAt: user.createdAt, collegeName: colleges.name })
    .from(user)
    .innerJoin(colleges, eq(user.collegeId, colleges.id))
    .where(eq(user.id, me.id))
    .limit(1);
  if (!row?.authorToken) redirect("/join");

  return {
    id: me.id,
    username: me.username,
    avatarId: me.avatarId,
    avatarUrl: me.avatarUrl,
    collegeId: me.collegeId,
    collegeName: row.collegeName,
    joinedAt: row.joinedAt,
    authorToken: row.authorToken,
  };
});
