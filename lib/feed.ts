import { and, asc, count, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db";
import { comments, postVotes, posts, presetAvatars, user } from "@/db/schema";
import { threadAlias } from "./alias";
import type { Student } from "./session";

export const SORTS = ["best", "hot", "new", "top"] as const;
export type Sort = (typeof SORTS)[number];

export const toSort = (value: unknown): Sort => SORTS.find((s) => s === value) ?? "best";

export type FeedPost = {
  id: string;
  board: string;
  title: string;
  body: string | null;
  score: number;
  replies: number;
  createdAt: Date;
  author: string | null;
  avatarUrl: string | null;
  mine: boolean;
  myVote: number;
};

type FeedOptions = {
  board?: string;
  sort?: Sort;
  query?: string;
  id?: string;
  filter?: "mine" | "upvoted" | "today";
  limit?: number;
};

const age = sql`extract(epoch from (now() - ${posts.createdAt}))`;
// Midnight in India, expressed as the UTC wall-clock time the column stores.
const todayStart = sql`(date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') at time zone 'UTC'`;

const ORDER: Record<Sort, SQL[]> = {
  // Score, fading as the post ages.
  best: [sql`${posts.netVotes} / power(${age} / 3600 + 2, 1.5) desc`, desc(posts.createdAt)],
  // What is busy in the last two days comes first.
  hot: [
    sql`(${age} < 172800) desc`,
    sql`(${posts.netVotes} + 2 * ${posts.replyCount}) desc`,
    desc(posts.createdAt),
  ],
  new: [desc(posts.createdAt)],
  top: [desc(posts.netVotes), desc(posts.createdAt)],
};

/** Published posts from the student's own college. Author tokens never leave this file. */
export async function getPosts(me: Student, options: FeedOptions = {}): Promise<FeedPost[]> {
  const { board, sort = "best", query, id, filter, limit = 50 } = options;
  const like = query ? `%${query.replace(/[\\%_]/g, "\\$&")}%` : null;

  return getDb()
    .select({
      id: posts.id,
      board: posts.tag,
      title: posts.title,
      body: posts.body,
      score: posts.netVotes,
      replies: posts.replyCount,
      createdAt: posts.createdAt,
      author: user.displayUsername,
      avatarUrl: presetAvatars.imageUrl,
      mine: sql<boolean>`${posts.authorToken} = ${me.authorToken}`,
      myVote: sql<number>`coalesce(${postVotes.value}, 0)`,
    })
    .from(posts)
    .leftJoin(user, eq(user.authorToken, posts.authorToken))
    .leftJoin(presetAvatars, eq(user.avatarId, presetAvatars.id))
    .leftJoin(
      postVotes,
      and(eq(postVotes.postId, posts.id), eq(postVotes.authorToken, me.authorToken)),
    )
    .where(
      and(
        eq(posts.collegeId, me.collegeId),
        eq(posts.status, "published"),
        board ? eq(posts.tag, board) : undefined,
        id ? eq(posts.id, id) : undefined,
        like ? or(ilike(posts.title, like), ilike(posts.body, like)) : undefined,
        filter === "mine" ? eq(posts.authorToken, me.authorToken) : undefined,
        filter === "upvoted"
          ? and(eq(postVotes.value, 1), ne(posts.authorToken, me.authorToken))
          : undefined,
        filter === "today" ? sql`${posts.createdAt} >= ${todayStart}` : undefined,
      ),
    )
    .orderBy(...ORDER[sort])
    // ponytail: newest 50, no paging. Add a cursor when a board outgrows one screen of scrolling.
    .limit(limit);
}

export type Reply = {
  id: string;
  body: string;
  createdAt: Date;
  name: string;
  isAuthor: boolean;
  mine: boolean;
};

/** Replies under a post: the poster keeps their username, everyone else gets a thread alias. */
export async function getReplies(me: Student, postId: string): Promise<Reply[]> {
  const rows = await getDb()
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      token: comments.authorToken,
      postToken: posts.authorToken,
      postUsername: user.displayUsername,
    })
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    .leftJoin(user, eq(user.authorToken, posts.authorToken))
    .where(and(eq(comments.postId, postId), eq(posts.collegeId, me.collegeId)))
    .orderBy(asc(comments.createdAt))
    .limit(500);

  const secret = process.env.BETTER_AUTH_SECRET!;
  return rows.map(({ token, postToken, postUsername, ...row }) => {
    const isAuthor = token === postToken;
    return {
      ...row,
      isAuthor,
      mine: token === me.authorToken,
      name: (isAuthor && postUsername) || threadAlias(token, postId, secret),
    };
  });
}

export async function getMyReplies(me: Student) {
  return getDb()
    .select({
      id: comments.id,
      body: comments.body,
      createdAt: comments.createdAt,
      postId: posts.id,
      postTitle: posts.title,
    })
    .from(comments)
    .innerJoin(posts, eq(posts.id, comments.postId))
    .where(and(eq(comments.authorToken, me.authorToken), eq(posts.status, "published")))
    .orderBy(desc(comments.createdAt))
    .limit(50);
}

export async function getMyStats(me: Student) {
  const [[mine], [replies]] = await Promise.all([
    getDb()
      .select({ posts: count(), score: sql<number>`coalesce(sum(${posts.netVotes}), 0)::int` })
      .from(posts)
      .where(and(eq(posts.authorToken, me.authorToken), eq(posts.status, "published"))),
    getDb()
      .select({ replies: count() })
      .from(comments)
      .where(eq(comments.authorToken, me.authorToken)),
  ]);
  return { posts: mine.posts, score: mine.score, replies: replies.replies };
}

/** Post and reply totals per board id. */
export async function getBoardStats(me: Student) {
  const rows = await getDb()
    .select({
      board: posts.tag,
      posts: count(),
      replies: sql<number>`coalesce(sum(${posts.replyCount}), 0)::int`,
    })
    .from(posts)
    .where(and(eq(posts.collegeId, me.collegeId), eq(posts.status, "published")))
    .groupBy(posts.tag);
  return new Map(rows.map((row) => [row.board, row]));
}
