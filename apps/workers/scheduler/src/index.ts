import { authorNotShadowbanned, getDb, schema, uuidv7 } from "@bbhub/db";
import { and, desc, eq, gte, isNull, lte } from "drizzle-orm";

export type SchedulerEnv = {
  DATABASE_URL?: string;
  HYPERDRIVE?: { connectionString: string };
};

const DROP_QUESTIONS = [
  "What is the most unhinged excuse you have used for missing an 8 AM lecture?",
  "One unwritten rule every fresher on your campus learns in week one?",
  "If your campus mess had a Michelin review, what one dish would carry it?",
  "Best 2 AM spot on campus that only seniors know about?",
  "What is the funniest thing a professor has accidentally projected on screen?",
  "Describe your hostel corridor at 1:30 AM in five words.",
];

export function isLocalDropHour(tz: string, now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour ?? "0") % 24;
  return hour === 21;
}

export async function runSchedulerCycle(
  env: SchedulerEnv,
  now = new Date(),
): Promise<{
  openedDrops: number;
  crownedDrops: number;
}> {
  const db = getDb(env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL);
  const liveCampuses = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.status, "live"));

  let openedDrops = 0;
  const recentWindow = new Date(now.getTime() - 20 * 60 * 60 * 1000);

  for (const campus of liveCampuses) {
    if (!isLocalDropHour(campus.tz, now)) continue;

    const [existingToday] = await db
      .select({ id: schema.drops.id })
      .from(schema.drops)
      .where(and(eq(schema.drops.campusId, campus.id), gte(schema.drops.opensAt, recentWindow)))
      .limit(1);

    if (existingToday) continue;

    const dayIndex = Math.floor(now.getTime() / (24 * 60 * 60 * 1000));
    const question = DROP_QUESTIONS[dayIndex % DROP_QUESTIONS.length] ?? DROP_QUESTIONS[0]!;
    await db.insert(schema.drops).values({
      id: uuidv7(),
      campusId: campus.id,
      question,
      opensAt: now,
      closesAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    });
    openedDrops += 1;
  }

  // Weekly global drop shared across all campuses (opens when none active in past 7 days)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const [recentGlobalDrop] = await db
    .select({ id: schema.drops.id })
    .from(schema.drops)
    .where(and(isNull(schema.drops.campusId), gte(schema.drops.opensAt, sevenDaysAgo)))
    .limit(1);

  if (!recentGlobalDrop && now.getUTCDay() === 0 && now.getUTCHours() >= 15) {
    const weekIdx = Math.floor(now.getTime() / (7 * 24 * 60 * 60 * 1000));
    await db.insert(schema.drops).values({
      id: uuidv7(),
      campusId: null,
      question: `Global Weekly Drop: ${DROP_QUESTIONS[weekIdx % DROP_QUESTIONS.length] ?? DROP_QUESTIONS[0]!}`,
      opensAt: now,
      closesAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    openedDrops += 1;
  }

  // Close expired drops without a crown yet and award the top answer
  const uncrownedExpired = await db
    .select()
    .from(schema.drops)
    .where(and(lte(schema.drops.closesAt, now), isNull(schema.drops.crownPostId)))
    .limit(50);

  let crownedDrops = 0;
  for (const drop of uncrownedExpired) {
    if (!drop.campusId) continue;
    const [topAnswer] = await db
      .select({ id: schema.posts.id })
      .from(schema.posts)
      .where(
        and(
          eq(schema.posts.campusId, drop.campusId),
          eq(schema.posts.kind, "drop_answer"),
          eq(schema.posts.status, "visible"),
          authorNotShadowbanned(schema.posts.authorId),
          gte(schema.posts.createdAt, drop.opensAt),
          lte(schema.posts.createdAt, drop.closesAt),
        ),
      )
      .orderBy(desc(schema.posts.up), desc(schema.posts.createdAt))
      .limit(1);

    if (topAnswer) {
      await db
        .update(schema.drops)
        .set({ crownPostId: topAnswer.id })
        .where(eq(schema.drops.id, drop.id));
      crownedDrops += 1;
    }
  }

  return { openedDrops, crownedDrops };
}

export default {
  async scheduled(_event: ScheduledEvent, env: SchedulerEnv) {
    await runSchedulerCycle(env);
  },
};
