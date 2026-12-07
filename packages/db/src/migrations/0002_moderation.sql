-- ---------------------------------------------------------------------------
-- 0002: Reporting + admin moderation
--
-- Additive only: the API that is live today keeps working after this runs.
--   * users: time-limited bans
--   * posts/comments: moderation queue state (visibility stays in "status")
--   * reports: one report per person per item, enforced by the database
--   * moderation_events: audit trail of every model, system and human decision
--   * RLS: content by shadowbanned authors is hidden from everyone but its author
-- ---------------------------------------------------------------------------

-- Users: bans can expire ----------------------------------------------------
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "banned_until" timestamptz;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "ban_reason" text;
CREATE INDEX IF NOT EXISTS "users_sanctioned_idx" ON "users" ("status") WHERE "status" <> 'active';

-- Posts & comments: queue state ---------------------------------------------
-- "status" (visible | processing | held | removed) still decides who can see an item.
-- "moderation_status" (approved | reported | hidden | removed) is where it sits in the queue.
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "moderation_status" text DEFAULT 'approved' NOT NULL;
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "report_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "posts" ADD COLUMN IF NOT EXISTS "hidden_at" timestamptz;
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderation_status" text DEFAULT 'approved' NOT NULL;
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "report_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "hidden_at" timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'posts_moderation_status_chk') THEN
    ALTER TABLE "posts" ADD CONSTRAINT "posts_moderation_status_chk"
      CHECK ("moderation_status" IN ('approved', 'reported', 'hidden', 'removed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'comments_moderation_status_chk') THEN
    ALTER TABLE "comments" ADD CONSTRAINT "comments_moderation_status_chk"
      CHECK ("moderation_status" IN ('approved', 'reported', 'hidden', 'removed'));
  END IF;
END
$$;

-- Reports: one per person per item. Keep the earliest of any duplicates (ids are UUIDv7,
-- so a smaller id is an earlier report) before the unique index goes on.
DELETE FROM "reports" a
  USING "reports" b
  WHERE a."reporter_id" = b."reporter_id"
    AND a."target_type" = b."target_type"
    AND a."target_id" = b."target_id"
    AND a."id" > b."id";
CREATE UNIQUE INDEX IF NOT EXISTS "reports_reporter_target_uidx"
  ON "reports" ("reporter_id", "target_type", "target_id");
CREATE INDEX IF NOT EXISTS "reports_target_idx" ON "reports" ("target_type", "target_id");

-- Backfill queue state from what is already there. 3 = MODERATION_CONFIG.reportQueueThreshold.
UPDATE "posts" SET
  "moderation_status" = CASE "status" WHEN 'held' THEN 'hidden' WHEN 'removed' THEN 'removed' ELSE 'approved' END,
  "hidden_at" = CASE WHEN "status" = 'held' THEN coalesce("hidden_at", now()) ELSE NULL END;
UPDATE "comments" SET
  "moderation_status" = CASE "status" WHEN 'held' THEN 'hidden' WHEN 'removed' THEN 'removed' ELSE 'approved' END,
  "hidden_at" = CASE WHEN "status" = 'held' THEN coalesce("hidden_at", now()) ELSE NULL END;

UPDATE "posts" p SET
  "report_count" = r.open_count,
  "moderation_status" = CASE
    WHEN p."moderation_status" = 'approved' AND (r.open_count >= 3 OR r.has_doxxing) THEN 'reported'
    ELSE p."moderation_status"
  END
FROM (
  SELECT "target_id", count(*)::int AS open_count, bool_or("reason" = 'doxxing') AS has_doxxing
  FROM "reports"
  WHERE "target_type" = 'post' AND "status" = 'open'
  GROUP BY "target_id"
) r
WHERE r."target_id" = p."id";

UPDATE "comments" cm SET
  "report_count" = r.open_count,
  "moderation_status" = CASE
    WHEN cm."moderation_status" = 'approved' AND (r.open_count >= 3 OR r.has_doxxing) THEN 'reported'
    ELSE cm."moderation_status"
  END
FROM (
  SELECT "target_id", count(*)::int AS open_count, bool_or("reason" = 'doxxing') AS has_doxxing
  FROM "reports"
  WHERE "target_type" = 'comment' AND "status" = 'open'
  GROUP BY "target_id"
) r
WHERE r."target_id" = cm."id";

CREATE INDEX IF NOT EXISTS "posts_moderation_queue_idx"
  ON "posts" ("moderation_status", "report_count" DESC)
  WHERE "moderation_status" IN ('reported', 'hidden');
CREATE INDEX IF NOT EXISTS "comments_moderation_queue_idx"
  ON "comments" ("moderation_status", "report_count" DESC)
  WHERE "moderation_status" IN ('reported', 'hidden');

-- Moderation events: append-only log of model, system and human decisions -----
CREATE TABLE IF NOT EXISTS "moderation_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid REFERENCES "campuses"("id") ON DELETE CASCADE,
  "target_type" text NOT NULL,
  "target_id" uuid NOT NULL,
  "source" text NOT NULL,
  "model_name" text,
  "model_version" text,
  "scores" jsonb,
  "decision" text NOT NULL,
  "actor_id" uuid,
  "reason" text,
  "details" jsonb,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "moderation_events_target_type_chk" CHECK ("target_type" IN ('post', 'comment', 'user')),
  CONSTRAINT "moderation_events_source_chk" CHECK ("source" IN ('model', 'system', 'human'))
);
CREATE INDEX IF NOT EXISTS "moderation_events_target_idx"
  ON "moderation_events" ("target_type", "target_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "moderation_events_created_idx" ON "moderation_events" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "moderation_events_decision_idx"
  ON "moderation_events" ("decision", "created_at" DESC);

-- RLS --------------------------------------------------------------------------
ALTER TABLE "moderation_events" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "moderation_events_staff_read" ON "moderation_events";
CREATE POLICY "moderation_events_staff_read" ON "moderation_events"
  FOR SELECT
  USING (current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod'));

-- Shadowbanned authors: their content is visible to themselves and staff only.
DROP POLICY IF EXISTS "posts_public_read" ON "posts";
CREATE POLICY "posts_public_read" ON "posts"
  FOR SELECT
  USING (
    (
      "status" = 'visible'
      AND NOT EXISTS (
        SELECT 1 FROM "users" u WHERE u."id" = "posts"."author_id" AND u."status" = 'shadowbanned'
      )
    )
    OR current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod')
    OR "author_id"::text = nullif(current_setting('app.user_id', true), '')
  );

DROP POLICY IF EXISTS "comments_public_read" ON "comments";
CREATE POLICY "comments_public_read" ON "comments"
  FOR SELECT
  USING (
    (
      "status" = 'visible'
      AND NOT EXISTS (
        SELECT 1 FROM "users" u WHERE u."id" = "comments"."author_id" AND u."status" = 'shadowbanned'
      )
    )
    OR current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod')
    OR "author_id"::text = nullif(current_setting('app.user_id', true), '')
  );
