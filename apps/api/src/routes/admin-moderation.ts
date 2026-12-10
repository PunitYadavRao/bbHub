import { threadAlias } from "@bbhub/auth";
import { hasAdminRole, MODERATION_CONFIG, type ModerationAction } from "@bbhub/config";
import {
  adminModerationActionSchema,
  adminModerationEventsQuerySchema,
  adminQueueQuerySchema,
  type ModerationTarget,
} from "@bbhub/contracts";
import { getDb, schema } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, asc, desc, eq, ne, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  inCampusScope,
  moderationCampusScope,
  opaqueAuthorRef,
  writeAudit,
} from "../lib/admin-scope.js";
import { getSecrets } from "../lib/dto.js";
import { type ActorContext, type ApiEnv, requireAdmin } from "../lib/middleware.js";
import { type DbOrTx, recordModerationEvent } from "../lib/moderation-events.js";
import { readSignInEmails } from "../lib/user-emails.js";

/**
 * /admin/moderation: the review queue, item detail and moderation actions.
 * Mounted under adminRoute (requireAdmin()), and narrowed again to moderators here.
 * Responses identify authors only by an opaque "Author #XXXXXX" label, never by id or handle.
 * The one exception: a super_admin's item detail adds an `identity` block (author and reporter
 * emails), and each such view is written to audit_log.
 */
export const adminModerationRoute = new Hono<ApiEnv>();

adminModerationRoute.use("*", requireAdmin("moderation"));

type TargetType = ModerationTarget["targetType"];
type QueueTab = "reported" | "hidden" | "actioned";

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);

function campusFilter(column: SQL, scope: string[] | null): SQL {
  return scope ? sql`AND ${column} IN ${scope}` : sql``;
}

function searchFilter(column: SQL, q: string | undefined): SQL {
  if (!q) return sql``;
  return sql`AND ${column} ILIKE ${`%${q.replace(/[\\%_]/g, "\\$&")}%`}`;
}

/** Posts and comments as one item list for the requested tab (a CTE named `items`). */
function itemsCte(tab: QueueTab, scope: string[] | null, q: string | undefined): SQL {
  const postCols = sql`'post'::text AS target_type, p.id AS target_id, p.campus_id, p.id AS post_id,
    p.kind, p.title, p.body, p.status, p.moderation_status, p.report_count, p.hidden_at, p.created_at`;
  const commentCols = sql`'comment'::text AS target_type, c.id AS target_id, c.campus_id, c.post_id,
    'comment'::text AS kind, NULL::text AS title, c.body, c.status, c.moderation_status,
    c.report_count, c.hidden_at, c.created_at`;

  if (tab === "actioned") {
    return sql`
      acted AS (
        SELECT DISTINCT ON (e.target_type, e.target_id)
          e.target_type, e.target_id, e.decision AS last_action, e.created_at AS acted_at, e.actor_id
        FROM moderation_events e
        WHERE e.source = 'human'
          AND e.target_type IN ('post', 'comment')
          AND e.created_at > now() - make_interval(days => ${MODERATION_CONFIG.recentlyActionedDays})
        ORDER BY e.target_type, e.target_id, e.created_at DESC
      ),
      items AS (
        SELECT ${postCols}, a.last_action, a.acted_at, a.actor_id
        FROM acted a JOIN posts p ON a.target_type = 'post' AND p.id = a.target_id
        WHERE true ${campusFilter(sql`p.campus_id`, scope)} ${searchFilter(sql`p.body`, q)}
        UNION ALL
        SELECT ${commentCols}, a.last_action, a.acted_at, a.actor_id
        FROM acted a JOIN comments c ON a.target_type = 'comment' AND c.id = a.target_id
        WHERE true ${campusFilter(sql`c.campus_id`, scope)} ${searchFilter(sql`c.body`, q)}
      )`;
  }

  const status = tab === "reported" ? "reported" : "hidden";
  return sql`
    items AS (
      SELECT ${postCols}, NULL::text AS last_action, NULL::timestamptz AS acted_at, NULL::uuid AS actor_id
      FROM posts p
      WHERE p.moderation_status = ${status} AND p.status <> 'removed'
        ${campusFilter(sql`p.campus_id`, scope)} ${searchFilter(sql`p.body`, q)}
      UNION ALL
      SELECT ${commentCols}, NULL::text, NULL::timestamptz, NULL::uuid
      FROM comments c
      WHERE c.moderation_status = ${status} AND c.status <> 'removed'
        ${campusFilter(sql`c.campus_id`, scope)} ${searchFilter(sql`c.body`, q)}
    )`;
}

function queueSql(opts: {
  tab: QueueTab;
  scope: string[] | null;
  q?: string;
  limit: number;
  offset: number;
}): SQL {
  const priority = [...MODERATION_CONFIG.priorityReasons];
  const priorityTest = priority.length > 0 ? sql`rp.reason IN ${priority}` : sql`false`;
  // Queue tabs show what is waiting now; the actioned tab shows everything that was reported.
  const openOnly = opts.tab === "actioned" ? sql`` : sql`AND rp.status = 'open'`;
  const orderBy =
    opts.tab === "reported"
      ? sql`priority DESC, i.report_count DESC, coalesce(r.first_open_at, i.created_at) ASC, i.target_id`
      : opts.tab === "hidden"
        ? sql`priority DESC, i.hidden_at DESC NULLS LAST, i.target_id`
        : sql`i.acted_at DESC, i.target_id`;

  return sql`
    WITH ${itemsCte(opts.tab, opts.scope, opts.q)}
    SELECT
      i.target_type, i.target_id, i.campus_id, ca.name AS campus_name, i.post_id, i.kind, i.title,
      left(i.body, 280) AS preview, i.status, i.moderation_status, i.report_count, i.hidden_at,
      i.created_at, i.last_action, i.acted_at, admin.handle AS acted_by,
      coalesce(r.reasons, '{}'::jsonb) AS reasons,
      coalesce(r.report_total, 0)::int AS report_total,
      coalesce(r.priority, false) AS priority,
      r.first_open_at, r.last_report_at,
      m.decision AS model_decision,
      count(*) OVER ()::int AS total
    FROM items i
    JOIN campuses ca ON ca.id = i.campus_id
    LEFT JOIN LATERAL (
      SELECT
        jsonb_object_agg(x.reason, x.n) AS reasons,
        sum(x.n) AS report_total,
        bool_or(x.priority) AS priority,
        min(x.first_open_at) AS first_open_at,
        max(x.last_at) AS last_report_at
      FROM (
        SELECT rp.reason, count(*)::int AS n,
          bool_or(rp.status = 'open' AND ${priorityTest}) AS priority,
          min(rp.created_at) FILTER (WHERE rp.status = 'open') AS first_open_at,
          max(rp.created_at) AS last_at
        FROM reports rp
        WHERE rp.target_type = i.target_type AND rp.target_id = i.target_id ${openOnly}
        GROUP BY rp.reason
      ) x
    ) r ON true
    LEFT JOIN LATERAL (
      SELECT me.decision FROM moderation_events me
      WHERE me.target_type = i.target_type AND me.target_id = i.target_id AND me.source = 'model'
      ORDER BY me.created_at DESC
      LIMIT 1
    ) m ON true
    LEFT JOIN users admin ON admin.id = i.actor_id
    ORDER BY ${orderBy}
    LIMIT ${opts.limit} OFFSET ${opts.offset}`;
}

function queueCountsSql(scope: string[] | null): SQL {
  const priority = [...MODERATION_CONFIG.priorityReasons];
  const priorityTest = priority.length > 0 ? sql`rp.reason IN ${priority}` : sql`false`;
  const count = (table: SQL, status: string, alias: string) => sql`
    (SELECT count(*) FROM ${table} WHERE moderation_status = ${status} AND status <> 'removed'
      ${campusFilter(sql.raw(`${alias}.campus_id`), scope)})`;
  return sql`
    SELECT
      (${count(sql`posts p`, "reported", "p")} + ${count(sql`comments c`, "reported", "c")})::int AS reported,
      (${count(sql`posts p`, "hidden", "p")} + ${count(sql`comments c`, "hidden", "c")})::int AS hidden,
      (SELECT count(*) FROM (
        SELECT DISTINCT rp.target_type, rp.target_id
        FROM reports rp
        LEFT JOIN posts p ON rp.target_type = 'post' AND p.id = rp.target_id
        LEFT JOIN comments c ON rp.target_type = 'comment' AND c.id = rp.target_id
        WHERE rp.status = 'open' AND ${priorityTest}
          AND coalesce(p.moderation_status, c.moderation_status) IN ('reported', 'hidden')
          AND coalesce(p.status, c.status) <> 'removed'
          ${campusFilter(sql`rp.campus_id`, scope)}
      ) x)::int AS priority`;
}

type QueueRow = Record<string, unknown>;

adminModerationRoute.get("/queue", zValidator("query", adminQueueQuerySchema), async (c) => {
  const actor = c.get("actor")!;
  const { tab, page, q } = c.req.valid("query");
  const scope = moderationCampusScope(actor);
  const pageSize = MODERATION_CONFIG.queuePageSize;

  if (scope && scope.length === 0) {
    return c.json({ tab, page, pageSize, total: 0, items: [], counts: emptyCounts() });
  }

  const db = getDb();
  const [rows, countRows] = await Promise.all([
    db.execute(queueSql({ tab, scope, q, limit: pageSize, offset: (page - 1) * pageSize })),
    db.execute(queueCountsSql(scope)),
  ]);

  const list = rows as unknown as QueueRow[];
  const counts = (countRows as unknown as QueueRow[])[0] ?? {};
  c.header("Cache-Control", "private, no-store");
  return c.json({
    tab,
    page,
    pageSize,
    total: Number(list[0]?.total ?? 0),
    counts: {
      reported: Number(counts.reported ?? 0),
      hidden: Number(counts.hidden ?? 0),
      priority: Number(counts.priority ?? 0),
    },
    items: list.map((r) => ({
      targetType: r.target_type as TargetType,
      targetId: String(r.target_id),
      postId: String(r.post_id),
      campusId: String(r.campus_id),
      campusName: String(r.campus_name),
      kind: String(r.kind),
      title: (r.title as string | null) ?? null,
      preview: String(r.preview ?? ""),
      status: String(r.status),
      moderationStatus: String(r.moderation_status),
      reportCount: Number(r.report_count ?? 0),
      reportTotal: Number(r.report_total ?? 0),
      reasons: (r.reasons as Record<string, number>) ?? {},
      priority: Boolean(r.priority),
      firstReportedAt: iso(r.first_open_at),
      lastReportedAt: iso(r.last_report_at),
      createdAt: iso(r.created_at),
      hiddenAt: iso(r.hidden_at),
      modelDecision: (r.model_decision as string | null) ?? null,
      lastAction: (r.last_action as string | null) ?? null,
      actedAt: iso(r.acted_at),
      actedBy: r.acted_by ? `@${String(r.acted_by)}` : r.acted_at ? "An admin" : null,
    })),
  });
});

function emptyCounts() {
  return { reported: 0, hidden: 0, priority: 0 };
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

const OVERVIEW_DAYS = 14;
const IST = "Asia/Kolkata";

/**
 * Daily counts for the last 14 IST days in one grouped query: new posts, new replies,
 * reports filed, moderator actions and automatic hides. Today and this week are sums of it.
 */
function overviewSql(scope: string[] | null): SQL {
  // Fixed constants, inlined so Postgres sees plain date arithmetic.
  const today = sql.raw(`(now() AT TIME ZONE '${IST}')::date`);
  const first = sql.raw(`((now() AT TIME ZONE '${IST}')::date - ${OVERVIEW_DAYS - 1})`);
  const since = sql`(${first}::timestamp AT TIME ZONE '${sql.raw(IST)}')`;
  const day = (col: SQL) => sql`(${col} AT TIME ZONE '${sql.raw(IST)}')::date`;
  return sql`
    WITH days AS (
      SELECT generate_series(${first}::date, ${today}, interval '1 day')::date AS day
    ),
    events AS (
      SELECT 'post'::text AS kind, ${day(sql`p.created_at`)} AS day FROM posts p
        WHERE p.created_at >= ${since} ${campusFilter(sql`p.campus_id`, scope)}
      UNION ALL
      SELECT 'comment', ${day(sql`c.created_at`)} FROM comments c
        WHERE c.created_at >= ${since} ${campusFilter(sql`c.campus_id`, scope)}
      UNION ALL
      SELECT 'report', ${day(sql`r.created_at`)} FROM reports r
        WHERE r.created_at >= ${since} ${campusFilter(sql`r.campus_id`, scope)}
      UNION ALL
      SELECT CASE WHEN e.source = 'human' THEN 'action' ELSE 'auto_hide' END,
        ${day(sql`e.created_at`)}
        FROM moderation_events e
        WHERE e.created_at >= ${since}
          AND (e.source = 'human' OR e.decision IN ('auto_hidden', 'hide'))
          AND e.target_type IN ('post', 'comment')
          ${campusFilter(sql`e.campus_id`, scope)}
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
      count(e.kind) FILTER (WHERE e.kind = 'post')::int AS posts,
      count(e.kind) FILTER (WHERE e.kind = 'comment')::int AS comments,
      count(e.kind) FILTER (WHERE e.kind = 'report')::int AS reports,
      count(e.kind) FILTER (WHERE e.kind = 'action')::int AS actions,
      count(e.kind) FILTER (WHERE e.kind = 'auto_hide')::int AS auto_hidden
    FROM days d
    LEFT JOIN events e ON e.day = d.day
    GROUP BY d.day
    ORDER BY d.day`;
}

type OverviewDay = {
  date: string;
  posts: number;
  comments: number;
  reports: number;
  actions: number;
  autoHidden: number;
};

function sumDays(days: OverviewDay[]) {
  return days.reduce(
    (acc, d) => ({
      posts: acc.posts + d.posts,
      comments: acc.comments + d.comments,
      reports: acc.reports + d.reports,
      actions: acc.actions + d.actions,
      autoHidden: acc.autoHidden + d.autoHidden,
    }),
    { posts: 0, comments: 0, reports: 0, actions: 0, autoHidden: 0 },
  );
}

adminModerationRoute.get("/overview", async (c) => {
  const actor = c.get("actor")!;
  const scope = moderationCampusScope(actor);
  c.header("Cache-Control", "private, no-store");
  if (scope && scope.length === 0) {
    return c.json({ days: [], today: sumDays([]), week: sumDays([]), queue: emptyCounts() });
  }

  const db = getDb();
  const [rows, countRows] = await Promise.all([
    db.execute(overviewSql(scope)),
    db.execute(queueCountsSql(scope)),
  ]);
  const days: OverviewDay[] = (rows as unknown as QueueRow[]).map((r) => ({
    date: String(r.date),
    posts: Number(r.posts),
    comments: Number(r.comments),
    reports: Number(r.reports),
    actions: Number(r.actions),
    autoHidden: Number(r.auto_hidden),
  }));
  const counts = (countRows as unknown as QueueRow[])[0] ?? {};
  return c.json({
    days,
    today: sumDays(days.slice(-1)),
    week: sumDays(days.slice(-7)),
    queue: {
      reported: Number(counts.reported ?? 0),
      hidden: Number(counts.hidden ?? 0),
      priority: Number(counts.priority ?? 0),
    },
  });
});

// ---------------------------------------------------------------------------
// Moderation events (the moderation half of the audit log)
// ---------------------------------------------------------------------------

const EVENTS_PAGE_SIZE = 50;

adminModerationRoute.get(
  "/events",
  zValidator("query", adminModerationEventsQuerySchema),
  async (c) => {
    const actor = c.get("actor")!;
    const { source, decision, page } = c.req.valid("query");
    const scope = moderationCampusScope(actor);
    const staff = hasAdminRole(actor.role, "staff");
    c.header("Cache-Control", "private, no-store");
    if (scope && scope.length === 0) {
      return c.json({ page, pageSize: EVENTS_PAGE_SIZE, total: 0, events: [] });
    }

    const rows = (await getDb().execute(sql`
      SELECT e.id, e.campus_id, ca.name AS campus_name, e.target_type, e.target_id, e.source,
        e.model_name, e.model_version, e.scores, e.decision, e.reason, e.details, e.created_at,
        a.handle AS actor_handle, (e.actor_id IS NOT NULL) AS has_actor,
        left(coalesce(p.body, cm.body), 160) AS preview,
        count(*) OVER ()::int AS total
      FROM moderation_events e
      LEFT JOIN campuses ca ON ca.id = e.campus_id
      LEFT JOIN users a ON a.id = e.actor_id
      LEFT JOIN posts p ON e.target_type = 'post' AND p.id = e.target_id
      LEFT JOIN comments cm ON e.target_type = 'comment' AND cm.id = e.target_id
      WHERE true
        ${scope ? sql`AND e.campus_id IN ${scope}` : sql``}
        ${source ? sql`AND e.source = ${source}` : sql``}
        ${decision ? sql`AND e.decision = ${decision}` : sql``}
      ORDER BY e.created_at DESC, e.id DESC
      LIMIT ${EVENTS_PAGE_SIZE} OFFSET ${(page - 1) * EVENTS_PAGE_SIZE}
    `)) as unknown as QueueRow[];

    return c.json({
      page,
      pageSize: EVENTS_PAGE_SIZE,
      total: Number(rows[0]?.total ?? 0),
      events: rows.map((r) => ({
        id: String(r.id),
        campusName: (r.campus_name as string | null) ?? null,
        targetType: String(r.target_type),
        // Account events name the account only for staff; campus mods see that it happened.
        targetId: r.target_type === "user" && !staff ? null : String(r.target_id),
        preview: (r.preview as string | null) ?? null,
        source: String(r.source),
        decision: String(r.decision),
        modelName: (r.model_name as string | null) ?? null,
        modelVersion: (r.model_version as string | null) ?? null,
        scores: (r.scores as Record<string, number> | null) ?? null,
        reason: (r.reason as string | null) ?? null,
        details: r.target_type === "user" && !staff ? null : (r.details ?? null),
        actor: r.actor_handle ? `@${String(r.actor_handle)}` : r.has_actor ? "An admin" : null,
        createdAt: iso(r.created_at),
      })),
    });
  },
);

// ---------------------------------------------------------------------------
// Item detail
// ---------------------------------------------------------------------------

const targetParamsSchema = z.object({
  type: z.enum(["post", "comment"]),
  id: z.string().uuid(),
});

async function loadItem(db: DbOrTx, type: TargetType, id: string, lock = false) {
  if (type === "post") {
    const query = db
      .select({
        id: schema.posts.id,
        campusId: schema.posts.campusId,
        postId: schema.posts.id,
        authorId: schema.posts.authorId,
        asHandle: schema.posts.asHandle,
        kind: schema.posts.kind,
        title: schema.posts.title,
        body: schema.posts.body,
        status: schema.posts.status,
        moderationStatus: schema.posts.moderationStatus,
        reportCount: schema.posts.reportCount,
        hiddenAt: schema.posts.hiddenAt,
        createdAt: schema.posts.createdAt,
        parentId: sql<string | null>`NULL::uuid`,
        depth: sql<number>`0`,
      })
      .from(schema.posts)
      .where(eq(schema.posts.id, id))
      .limit(1);
    const [row] = lock ? await query.for("update") : await query;
    return row ?? null;
  }
  const query = db
    .select({
      id: schema.comments.id,
      campusId: schema.comments.campusId,
      postId: schema.comments.postId,
      authorId: schema.comments.authorId,
      asHandle: schema.comments.asHandle,
      kind: sql<string>`'comment'`,
      title: sql<string | null>`NULL::text`,
      body: schema.comments.body,
      status: schema.comments.status,
      moderationStatus: schema.comments.moderationStatus,
      reportCount: schema.comments.reportCount,
      hiddenAt: schema.comments.hiddenAt,
      createdAt: schema.comments.createdAt,
      parentId: schema.comments.parentId,
      depth: schema.comments.depth,
    })
    .from(schema.comments)
    .where(eq(schema.comments.id, id))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;
  return row ?? null;
}

adminModerationRoute.get("/items/:type/:id", zValidator("param", targetParamsSchema), async (c) => {
  const actor = c.get("actor")!;
  const { type, id } = c.req.valid("param");
  const db = getDb();
  const { aliasSecret } = getSecrets();

  const item = await loadItem(db, type, id);
  if (!item) return c.json({ error: "Item not found" }, 404);
  if (!inCampusScope(moderationCampusScope(actor), item.campusId)) {
    return c.json({ error: "This item belongs to another campus." }, 403);
  }

  const [campus] = await db
    .select({ name: schema.campuses.name, slug: schema.campuses.slug })
    .from(schema.campuses)
    .where(eq(schema.campuses.id, item.campusId));

  const [post] = await db
    .select({
      id: schema.posts.id,
      authorId: schema.posts.authorId,
      asHandle: schema.posts.asHandle,
      authorHandle: schema.users.handle,
      kind: schema.posts.kind,
      title: schema.posts.title,
      body: schema.posts.body,
      status: schema.posts.status,
      moderationStatus: schema.posts.moderationStatus,
      createdAt: schema.posts.createdAt,
    })
    .from(schema.posts)
    .innerJoin(schema.users, eq(schema.users.id, schema.posts.authorId))
    .where(eq(schema.posts.id, item.postId));

  // Public-facing labels only: the thread alias or @handle readers already see, plus OP.
  const label = (authorId: string, asHandle: boolean, handle: string | null) =>
    asHandle && handle ? `@${handle}` : threadAlias(authorId, item.postId, aliasSecret);

  const threadRows = await db
    .select({
      id: schema.comments.id,
      parentId: schema.comments.parentId,
      depth: schema.comments.depth,
      authorId: schema.comments.authorId,
      asHandle: schema.comments.asHandle,
      authorHandle: schema.users.handle,
      body: schema.comments.body,
      status: schema.comments.status,
      moderationStatus: schema.comments.moderationStatus,
      createdAt: schema.comments.createdAt,
    })
    .from(schema.comments)
    .innerJoin(schema.users, eq(schema.users.id, schema.comments.authorId))
    .where(eq(schema.comments.postId, item.postId))
    .orderBy(asc(schema.comments.createdAt))
    .limit(200);

  // For a comment show its ancestors, itself and its direct replies; for a post, the first replies.
  let thread = threadRows;
  if (type === "comment") {
    const byId = new Map(threadRows.map((r) => [r.id, r]));
    const keep = new Set<string>([item.id]);
    let cursor = byId.get(item.id)?.parentId ?? null;
    while (cursor && !keep.has(cursor)) {
      keep.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
    for (const r of threadRows) if (r.parentId === item.id) keep.add(r.id);
    thread = threadRows.filter((r) => keep.has(r.id));
  } else {
    thread = threadRows.slice(0, 50);
  }

  const [reportRows, history, author, otherPosts, otherComments] = await Promise.all([
    db
      .select({
        reporterId: schema.reports.reporterId,
        reason: schema.reports.reason,
        note: schema.reports.detail,
        status: schema.reports.status,
        weight: schema.reports.weight,
        createdAt: schema.reports.createdAt,
      })
      .from(schema.reports)
      .where(and(eq(schema.reports.targetType, type), eq(schema.reports.targetId, id)))
      .orderBy(desc(schema.reports.createdAt))
      .limit(200),
    db
      .select({
        id: schema.moderationEvents.id,
        source: schema.moderationEvents.source,
        decision: schema.moderationEvents.decision,
        modelName: schema.moderationEvents.modelName,
        modelVersion: schema.moderationEvents.modelVersion,
        scores: schema.moderationEvents.scores,
        reason: schema.moderationEvents.reason,
        details: schema.moderationEvents.details,
        actorHandle: schema.users.handle,
        actorId: schema.moderationEvents.actorId,
        createdAt: schema.moderationEvents.createdAt,
      })
      .from(schema.moderationEvents)
      .leftJoin(schema.users, eq(schema.users.id, schema.moderationEvents.actorId))
      .where(
        and(eq(schema.moderationEvents.targetType, type), eq(schema.moderationEvents.targetId, id)),
      )
      .orderBy(desc(schema.moderationEvents.createdAt))
      .limit(100),
    db
      .select({
        status: schema.users.status,
        bannedUntil: schema.users.bannedUntil,
        isStaff: sql<boolean>`${schema.users.role} <> 'user'`,
      })
      .from(schema.users)
      .where(eq(schema.users.id, item.authorId)),
    db
      .select({
        id: schema.posts.id,
        title: schema.posts.title,
        body: sql<string>`left(${schema.posts.body}, 280)`,
        status: schema.posts.status,
        moderationStatus: schema.posts.moderationStatus,
        createdAt: schema.posts.createdAt,
      })
      .from(schema.posts)
      .where(
        and(
          eq(schema.posts.authorId, item.authorId),
          eq(schema.posts.campusId, item.campusId),
          type === "post" ? ne(schema.posts.id, id) : undefined,
        ),
      )
      .orderBy(desc(schema.posts.createdAt))
      .limit(20),
    db
      .select({
        id: schema.comments.id,
        postId: schema.comments.postId,
        body: sql<string>`left(${schema.comments.body}, 280)`,
        status: schema.comments.status,
        moderationStatus: schema.comments.moderationStatus,
        createdAt: schema.comments.createdAt,
      })
      .from(schema.comments)
      .where(
        and(
          eq(schema.comments.authorId, item.authorId),
          eq(schema.comments.campusId, item.campusId),
          type === "comment" ? ne(schema.comments.id, id) : undefined,
        ),
      )
      .orderBy(desc(schema.comments.createdAt))
      .limit(20),
  ]);

  const authorRow = author[0];
  c.header("Cache-Control", "private, no-store");
  // Super admins see who wrote and who reported this item, by sign-in email. Logged every time.
  let identity: {
    authorId: string;
    authorEmail: string | null;
    reporters: Array<{ userId: string; email: string | null; reason: string; createdAt: string }>;
  } | null = null;
  if (hasAdminRole(actor.role, "identity")) {
    const emails = await readSignInEmails(db, [
      item.authorId,
      ...reportRows.map((r) => r.reporterId),
    ]);
    identity = {
      authorId: item.authorId,
      authorEmail: emails.get(item.authorId) ?? null,
      reporters: reportRows.map((r) => ({
        userId: r.reporterId,
        email: emails.get(r.reporterId) ?? null,
        reason: r.reason,
        createdAt: iso(r.createdAt)!,
      })),
    };
    await writeAudit(db, {
      actorId: actor.userId,
      action: "identity.view_item",
      targetType: type,
      targetId: id,
      reason: "Viewed author and reporter emails on a moderation item",
      ipHash: c.get("ipHash"),
    });
  }

  return c.json({
    item: {
      targetType: type,
      targetId: item.id,
      postId: item.postId,
      campusId: item.campusId,
      campusName: campus?.name ?? "",
      campusSlug: campus?.slug ?? "",
      kind: item.kind,
      title: item.title,
      body: item.body,
      authorLabel: label(item.authorId, item.asHandle, null),
      status: item.status,
      moderationStatus: item.moderationStatus,
      reportCount: item.reportCount,
      hiddenAt: iso(item.hiddenAt),
      createdAt: iso(item.createdAt),
    },
    author: {
      ref: opaqueAuthorRef(item.authorId),
      status: authorRow?.status ?? "unknown",
      bannedUntil: iso(authorRow?.bannedUntil),
      isStaff: Boolean(authorRow?.isStaff),
      otherPosts: otherPosts.map((p) => ({ ...p, createdAt: iso(p.createdAt) })),
      otherComments: otherComments.map((cm) => ({ ...cm, createdAt: iso(cm.createdAt) })),
    },
    thread: {
      post: post
        ? {
            id: post.id,
            kind: post.kind,
            title: post.title,
            body: post.body,
            status: post.status,
            moderationStatus: post.moderationStatus,
            authorLabel: label(post.authorId, post.asHandle, post.authorHandle),
            createdAt: iso(post.createdAt),
            isTarget: type === "post",
          }
        : null,
      comments: thread.map((r) => ({
        id: r.id,
        parentId: r.parentId,
        depth: r.depth,
        body: r.body,
        status: r.status,
        moderationStatus: r.moderationStatus,
        authorLabel: label(r.authorId, r.asHandle, r.authorHandle),
        isOp: post ? r.authorId === post.authorId : false,
        isTarget: type === "comment" && r.id === id,
        createdAt: iso(r.createdAt),
      })),
    },
    reports: reportRows.map(({ reporterId: _reporterId, ...r }) => ({
      ...r,
      createdAt: iso(r.createdAt),
    })),
    ...(identity ? { identity } : {}),
    history: history.map((h) => ({
      id: h.id,
      source: h.source,
      decision: h.decision,
      modelName: h.modelName,
      modelVersion: h.modelVersion,
      scores: h.scores,
      reason: h.reason,
      details: h.details,
      actor: h.actorHandle ? `@${h.actorHandle}` : h.actorId ? "An admin" : null,
      createdAt: iso(h.createdAt),
    })),
  });
});

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

const NEXT_STATE: Record<
  ModerationAction,
  { status: "visible" | "held" | "removed"; moderationStatus: "approved" | "hidden" | "removed" }
> = {
  approve: { status: "visible", moderationStatus: "approved" },
  hide: { status: "held", moderationStatus: "hidden" },
  remove: { status: "removed", moderationStatus: "removed" },
  // Sanctioning the author also takes this item down; Approve restores it later if needed.
  shadowban: { status: "held", moderationStatus: "hidden" },
  ban: { status: "held", moderationStatus: "hidden" },
};

type ActionOutcome = { ok: true } | { ok: false; error: string };

export async function applyModerationAction(
  actor: ActorContext,
  target: ModerationTarget,
  input: { action: ModerationAction; reason: string; banDays?: number | null },
  ipHash: string,
  bulkSize = 1,
): Promise<ActionOutcome> {
  const db = getDb();
  const scope = moderationCampusScope(actor);

  return db.transaction(async (tx) => {
    const item = await loadItem(tx, target.targetType, target.targetId, true);
    if (!item) return { ok: false, error: "Item not found" };
    if (!inCampusScope(scope, item.campusId)) {
      return { ok: false, error: "This item belongs to another campus." };
    }

    const now = new Date();
    const details: Record<string, unknown> = {
      previousStatus: item.status,
      previousModerationStatus: item.moderationStatus,
    };
    if (bulkSize > 1) details.bulkSize = bulkSize;

    if (input.action === "shadowban" || input.action === "ban") {
      if (item.authorId === actor.userId) {
        return { ok: false, error: "You can't sanction your own account." };
      }
      const [author] = await tx
        .select({ role: schema.users.role })
        .from(schema.users)
        .where(eq(schema.users.id, item.authorId))
        .for("update");
      if (!author) return { ok: false, error: "Author account no longer exists." };
      if (hasAdminRole(author.role, "panel")) {
        return { ok: false, error: "The author is on the admin team; change their role first." };
      }
      const bannedUntil =
        input.action === "ban" && input.banDays
          ? new Date(now.getTime() + input.banDays * 86_400_000)
          : null;
      await tx
        .update(schema.users)
        .set({
          status: input.action === "ban" ? "banned" : "shadowbanned",
          bannedUntil,
          banReason: input.reason,
          updatedAt: now,
        })
        .where(eq(schema.users.id, item.authorId));
      // The author is recorded only as "sanctioned"; their id never enters the item's history.
      details.authorSanction = input.action;
      if (input.action === "ban") {
        details.banDays = input.banDays ?? null;
        details.bannedUntil = bannedUntil?.toISOString() ?? null;
      }
    }

    const next = NEXT_STATE[input.action];
    const values = {
      status: next.status,
      moderationStatus: next.moderationStatus,
      reportCount: 0,
      hiddenAt: next.status === "visible" ? null : (item.hiddenAt ?? now),
    };
    if (target.targetType === "post") {
      await tx.update(schema.posts).set(values).where(eq(schema.posts.id, target.targetId));
    } else {
      await tx.update(schema.comments).set(values).where(eq(schema.comments.id, target.targetId));
    }

    // Every open report on the item is now answered.
    await tx
      .update(schema.reports)
      .set({
        status: input.action === "approve" ? "dismissed" : "upheld",
        handledBy: actor.userId,
        handledAt: now,
      })
      .where(
        and(
          eq(schema.reports.targetType, target.targetType),
          eq(schema.reports.targetId, target.targetId),
          eq(schema.reports.status, "open"),
        ),
      );

    await recordModerationEvent(tx, {
      campusId: item.campusId,
      targetType: target.targetType,
      targetId: target.targetId,
      source: "human",
      decision: input.action,
      actorId: actor.userId,
      reason: input.reason,
      details,
    });
    await writeAudit(tx, {
      actorId: actor.userId,
      action: `moderation.${input.action}`,
      targetType: target.targetType,
      targetId: target.targetId,
      before: { status: item.status, moderationStatus: item.moderationStatus },
      after: { status: next.status, moderationStatus: next.moderationStatus },
      reason: input.reason,
      ipHash,
    });
    return { ok: true };
  });
}

adminModerationRoute.post(
  "/actions",
  zValidator("json", adminModerationActionSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const input = c.req.valid("json");

    const results: Array<ModerationTarget & ActionOutcome> = [];
    for (const target of input.items) {
      const outcome = await applyModerationAction(
        actor,
        target,
        input,
        c.get("ipHash"),
        input.items.length,
      );
      results.push({ ...target, ...outcome });
    }

    const processed = results.filter((r) => r.ok).length;
    return c.json(
      {
        ok: processed === results.length,
        processed,
        failed: results.filter((r) => !r.ok),
      },
      processed === 0 ? 422 : 200,
    );
  },
);
