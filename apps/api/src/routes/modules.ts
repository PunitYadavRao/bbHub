import { CACHE_HEADERS } from "@bbhub/config";
import {
  issueStatusUpdateInputSchema,
  messRateInputSchema,
  qnaAnswerInputSchema,
  qnaAskInputSchema,
  wordleGuessInputSchema,
} from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { evaluateWordleGuess, getDailyCampusWord, wordleRowToEmoji } from "@bbhub/modules";
import { computeBenchWarsActivityScore, computeHotScore } from "@bbhub/ranking";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { toCampusSummary, toPostCardDto } from "../lib/dto.js";
import { type ApiEnv, assertCampusMember, requireVerified } from "../lib/middleware.js";
import {
  initialModerationState,
  moderateText,
  moderationFlags,
  recordModelDecision,
} from "../lib/moderate.js";
import { visibleToViewer } from "../lib/visibility.js";

export const modulesRoute = new Hono<ApiEnv>();

/** Bench Wars: campus vs campus leaderboards (most active + funniest drop answers) */
modulesRoute.get("/bench-wars", async (c) => {
  const db = getDb();
  const liveCampuses = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.status, "live"))
    .limit(50);

  const postStats = await db
    .select({
      campusId: schema.posts.campusId,
      postsCount: sql<number>`count(*)::int`,
      commentsSum: sql<number>`coalesce(sum(${schema.posts.commentCount}), 0)::int`,
      maxDropUp: sql<number>`coalesce(max(${schema.posts.up}) filter (where ${schema.posts.kind} = 'drop_answer'), 0)::int`,
    })
    .from(schema.posts)
    .where(eq(schema.posts.status, "visible"))
    .groupBy(schema.posts.campusId);

  const statMap = new Map(postStats.map((s) => [s.campusId, s]));

  const leaderboard = liveCampuses
    .map((campus) => {
      const s = statMap.get(campus.id);
      const score = computeBenchWarsActivityScore({
        campusId: campus.id,
        postsLast7d: s?.postsCount ?? 0,
        commentsLast7d: s?.commentsSum ?? 0,
        topDropUpvotes: s?.maxDropUp ?? 0,
        activeMembers: Math.max(campus.memberCount, 10),
      });
      return {
        campus: toCampusSummary(campus),
        postsCount: s?.postsCount ?? 0,
        commentsCount: s?.commentsSum ?? 0,
        topDropUpvotes: s?.maxDropUp ?? 0,
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 20);

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({ leaderboard });
});

/** Mess Menu Ratings */
modulesRoute.get("/:campusSlug/mess", async (c) => {
  const slug = c.req.param("campusSlug");
  const db = getDb();
  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const items = await db
    .select()
    .from(schema.messItems)
    .where(eq(schema.messItems.campusId, campus.id))
    .orderBy(desc(schema.messItems.serveDate));

  return c.json({ campus: toCampusSummary(campus), items });
});

modulesRoute.post(
  "/:campusSlug/mess/rate",
  requireVerified,
  zValidator("json", messRateInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const input = c.req.valid("json");
    if (!assertCampusMember(actor, input.campusId)) {
      return c.json({ error: "Verify your membership in this campus first." }, 403);
    }

    const db = getDb();
    await db
      .insert(schema.messRatings)
      .values({
        campusId: input.campusId,
        itemId: input.itemId,
        userId: actor.userId,
        rating: input.rating,
        note: input.note ?? null,
      })
      .onConflictDoUpdate({
        target: [schema.messRatings.itemId, schema.messRatings.userId],
        set: { rating: input.rating, note: input.note ?? null },
      });

    const [agg] = await db
      .select({
        avg: sql<number>`avg(${schema.messRatings.rating})::real`,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.messRatings)
      .where(eq(schema.messRatings.itemId, input.itemId));

    await db
      .update(schema.messItems)
      .set({
        avgRating: Number((agg?.avg ?? input.rating).toFixed(2)),
        ratingCount: agg?.cnt ?? 1,
      })
      .where(eq(schema.messItems.id, input.itemId));

    return c.json({ ok: true, avgRating: agg?.avg ?? input.rating, ratingCount: agg?.cnt ?? 1 });
  },
);

/** Campus Wordle */
modulesRoute.get("/:campusSlug/wordle", async (c) => {
  const slug = c.req.param("campusSlug");
  const db = getDb();
  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const today = new Date().toISOString().slice(0, 10);
  const results = await db
    .select({
      id: schema.wordleResults.id,
      guesses: schema.wordleResults.guesses,
      solved: schema.wordleResults.solved,
      grid: schema.wordleResults.grid,
      createdAt: schema.wordleResults.createdAt,
    })
    .from(schema.wordleResults)
    .where(
      and(eq(schema.wordleResults.campusId, campus.id), eq(schema.wordleResults.gameDate, today)),
    )
    .orderBy(desc(schema.wordleResults.createdAt))
    .limit(20);

  return c.json({ campus: toCampusSummary(campus), date: today, recentResults: results });
});

modulesRoute.post(
  "/:campusSlug/wordle/guess",
  requireVerified,
  zValidator("json", wordleGuessInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const { campusId, guess } = c.req.valid("json");
    if (!assertCampusMember(actor, campusId)) {
      return c.json({ error: "Verify your membership in this campus first." }, 403);
    }

    const today = new Date().toISOString().slice(0, 10);
    const target = getDailyCampusWord(campusId, today);
    const states = evaluateWordleGuess(target, guess);
    const solved = states.every((s) => s === "correct");
    const emojiRow = wordleRowToEmoji(states);

    if (solved) {
      const db = getDb();
      await db
        .insert(schema.wordleResults)
        .values({
          id: uuidv7(),
          campusId,
          userId: actor.userId,
          gameDate: today,
          guesses: 1,
          solved: true,
          grid: emojiRow,
        })
        .onConflictDoNothing();
    }

    return c.json({ states, solved, emojiRow });
  },
);

/** Hostel League */
modulesRoute.get("/:campusSlug/hostel-league", async (c) => {
  const slug = c.req.param("campusSlug");
  const db = getDb();
  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const standings = await db
    .select({
      hostelName: schema.hostelPoints.hostelName,
      totalPoints: sql<number>`sum(${schema.hostelPoints.points})::int`,
    })
    .from(schema.hostelPoints)
    .where(eq(schema.hostelPoints.campusId, campus.id))
    .groupBy(schema.hostelPoints.hostelName)
    .orderBy(desc(sql`sum(${schema.hostelPoints.points})`));

  return c.json({ campus: toCampusSummary(campus), standings });
});

/** Facilities Issue Board */
modulesRoute.get("/:campusSlug/issues", async (c) => {
  const slug = c.req.param("campusSlug");
  const db = getDb();
  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const issues = await db
    .select({
      id: schema.posts.id,
      campusId: schema.posts.campusId,
      campusSlug: schema.campuses.slug,
      campusName: schema.campuses.name,
      authorId: schema.posts.authorId,
      authorHandle: schema.users.handle,
      authorRole: schema.users.role,
      authorIsOfficial: schema.users.isOfficial,
      asHandle: schema.posts.asHandle,
      kind: schema.posts.kind,
      moduleKey: schema.posts.moduleKey,
      title: schema.posts.title,
      body: schema.posts.body,
      pollOptions: schema.posts.pollOptions,
      up: schema.posts.up,
      down: schema.posts.down,
      hot: schema.posts.hot,
      commentCount: schema.posts.commentCount,
      status: schema.posts.status,
      createdAt: schema.posts.createdAt,
    })
    .from(schema.posts)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.posts.campusId))
    .innerJoin(schema.users, eq(schema.users.id, schema.posts.authorId))
    .where(
      and(
        eq(schema.posts.campusId, campus.id),
        eq(schema.posts.kind, "issue"),
        eq(schema.posts.status, "visible"),
        visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
      ),
    )
    .orderBy(desc(schema.posts.up), desc(schema.posts.createdAt))
    .limit(40);

  return c.json({
    campus: toCampusSummary(campus),
    issues: issues.map((i) => toPostCardDto(i)),
  });
});

modulesRoute.post(
  "/:campusSlug/issues/:postId/status",
  requireVerified,
  zValidator("json", issueStatusUpdateInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    if (actor.role !== "campus_mod" && actor.role !== "staff" && actor.role !== "super_admin") {
      return c.json({ error: "Only campus mods or staff can update issue status." }, 403);
    }
    const input = c.req.valid("json");
    const db = getDb();
    const [post] = await db
      .select()
      .from(schema.posts)
      .where(eq(schema.posts.id, input.postId))
      .limit(1);
    if (!post) return c.json({ error: "Issue not found" }, 404);

    await db.insert(schema.issueUpdates).values({
      id: uuidv7(),
      campusId: post.campusId,
      postId: post.id,
      status: input.status,
      note: input.note,
      actorId: actor.userId,
    });

    return c.json({ ok: true });
  },
);

/** Applicant Q&A (SEO engine: prospective students ask, verified students answer) */
modulesRoute.get("/:campusSlug/qna", async (c) => {
  const slug = c.req.param("campusSlug");
  const db = getDb();
  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const questions = await db
    .select()
    .from(schema.qnaQuestions)
    .where(
      and(eq(schema.qnaQuestions.campusId, campus.id), eq(schema.qnaQuestions.status, "visible")),
    )
    .orderBy(desc(schema.qnaQuestions.createdAt))
    .limit(40);

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({ campus: toCampusSummary(campus), questions });
});

modulesRoute.post("/:campusSlug/qna/ask", zValidator("json", qnaAskInputSchema), async (c) => {
  const input = c.req.valid("json");
  const mod = await moderateText(input.question);

  const db = getDb();
  const id = uuidv7();
  await db.insert(schema.qnaQuestions).values({
    id,
    campusId: input.campusId,
    question: input.question,
    applicantLabel: input.applicantLabel,
    // Questions are not posts, so only the outcome is kept here (no moderation event).
    status: mod.decision === "hide" ? "held" : "visible",
  });

  return c.json({ ok: true, id }, 201);
});

modulesRoute.post(
  "/:campusSlug/qna/:questionId/answer",
  requireVerified,
  zValidator("json", qnaAnswerInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const input = c.req.valid("json");
    const db = getDb();

    const [q] = await db
      .select()
      .from(schema.qnaQuestions)
      .where(eq(schema.qnaQuestions.id, input.questionId))
      .limit(1);
    if (!q) return c.json({ error: "Question not found" }, 404);
    if (!assertCampusMember(actor, q.campusId)) {
      return c.json({ error: "Only verified students of this campus can answer." }, 403);
    }

    const mod = await moderateText(input.body);
    const postId = uuidv7();
    const now = new Date();
    const hot = computeHotScore({
      netWeightedVotes: 1,
      createdAtSec: Math.floor(now.getTime() / 1000),
    });
    const initial = initialModerationState(mod, now);

    await db.insert(schema.posts).values({
      id: postId,
      campusId: q.campusId,
      authorId: actor.userId,
      asHandle: input.asHandle && Boolean(actor.handle),
      kind: "question",
      moduleKey: "qna",
      title: q.question,
      body: input.body,
      hot,
      ...initial,
      moderationFlags: moderationFlags(mod),
      createdAt: now,
    });
    await recordModelDecision(db, mod, {
      campusId: q.campusId,
      targetType: "post",
      targetId: postId,
    });

    // A held answer doesn't count until a moderator approves it.
    if (initial.status === "visible")
      await db
        .update(schema.qnaQuestions)
        .set({
          answerCount: sql`${schema.qnaQuestions.answerCount} + 1`,
          topAnswerPostId: q.topAnswerPostId ?? postId,
        })
        .where(eq(schema.qnaQuestions.id, q.id));

    return c.json({ ok: true, postId }, 201);
  },
);
