import { authorNotShadowbanned, getDb, schema, uuidv7 } from "@bbhub/db";
import { computeGlobalHotScore, computeHotScore } from "@bbhub/ranking";
import { and, desc, eq, gte, lt, lte, sql } from "drizzle-orm";

export type RankerEnv = {
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString: string };
};

export function localTimeParts(tz: string, now = new Date()): { hour: number; dateYmd: string } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const dateYmd = `${map.year}-${map.month}-${map.day}`;
  const hour = Number(map.hour ?? "0") % 24;
  return { hour, dateYmd };
}

export async function runRankerCycle(
  env: RankerEnv,
  now = new Date(),
): Promise<{
  recomputedPosts: number;
  globalScored: number;
  snapshotsCreated: number;
  trustPromotions: number;
}> {
  const db = getDb(env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL);
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000);

  // Recompute hot scores for recent visible posts alongside campus size for global fairness
  const recentPosts = await db
    .select({
      post: schema.posts,
      memberCount: schema.campuses.memberCount,
    })
    .from(schema.posts)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.posts.campusId))
    .where(and(eq(schema.posts.status, "visible"), gte(schema.posts.createdAt, since)))
    .limit(500);

  let globalScored = 0;
  for (const row of recentPosts) {
    const { post, memberCount } = row;
    const netWeightedVotes = post.up - post.down;
    const createdAtSec = Math.floor(post.createdAt.getTime() / 1000);
    const hot = computeHotScore({
      netWeightedVotes,
      distinctCommenters: post.commentCount,
      createdAtSec,
    });
    const globalHot = computeGlobalHotScore({
      netWeightedVotes,
      distinctCommenters: post.commentCount,
      createdAtSec,
      activeCampusMembers: memberCount,
      firstHourVotes: post.up,
      isModerationClean: post.status === "visible" && !post.moderationFlags,
    });
    if (globalHot !== null && Number.isFinite(globalHot)) {
      globalScored += 1;
    }
    if (Math.abs(hot - post.hot) > 0.0001) {
      await db.update(schema.posts).set({ hot }).where(eq(schema.posts.id, post.id));
    }
  }

  // Snapshot Top 10 Today for live campuses currently in midnight hour (00:xx local time)
  const liveCampuses = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.status, "live"));

  let snapshotsCreated = 0;
  for (const campus of liveCampuses) {
    const { hour, dateYmd } = localTimeParts(campus.tz, now);
    if (hour !== 0) continue;

    const topPosts = await db
      .select({ id: schema.posts.id })
      .from(schema.posts)
      .where(
        and(
          eq(schema.posts.campusId, campus.id),
          eq(schema.posts.status, "visible"),
          authorNotShadowbanned(schema.posts.authorId),
        ),
      )
      .orderBy(desc(sql`${schema.posts.up} - ${schema.posts.down}`), desc(schema.posts.hot))
      .limit(10);

    if (topPosts.length === 0) continue;

    await db
      .insert(schema.top10Snapshots)
      .values({
        id: uuidv7(),
        campusId: campus.id,
        countryCode: campus.countryCode,
        date: dateYmd,
        postIds: topPosts.map((p) => p.id),
      })
      .onConflictDoNothing();
    snapshotsCreated += 1;
  }

  // Discourse-style automatic trust promotion based on account age + upvotes (karma)
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  const promotedTo1 = await db
    .update(schema.users)
    .set({ trustLevel: 1, updatedAt: now })
    .where(
      and(
        eq(schema.users.status, "active"),
        eq(schema.users.trustLevel, 0),
        gte(schema.users.karma, 3),
        lte(schema.users.createdAt, oneDayAgo),
      ),
    )
    .returning({ id: schema.users.id });

  const promotedTo2 = await db
    .update(schema.users)
    .set({ trustLevel: 2, updatedAt: now })
    .where(
      and(
        eq(schema.users.status, "active"),
        lt(schema.users.trustLevel, 2),
        gte(schema.users.karma, 25),
        lte(schema.users.createdAt, fourteenDaysAgo),
      ),
    )
    .returning({ id: schema.users.id });

  return {
    recomputedPosts: recentPosts.length,
    globalScored,
    snapshotsCreated,
    trustPromotions: promotedTo1.length + promotedTo2.length,
  };
}

export default {
  async scheduled(_event: ScheduledEvent, env: RankerEnv) {
    await runRankerCycle(env);
  },
};
