-- BBHub Global Initial Schema, Extensions, Indexes, and Row-Level Security

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS citext;

-- Helper for GIN trigram indexing over aliases array
CREATE OR REPLACE FUNCTION bbhub_immutable_array_to_string(arr text[])
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT array_to_string(arr, ' ');
$$;

CREATE TABLE IF NOT EXISTS "campuses" (
  "id" uuid PRIMARY KEY NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "short_name" text,
  "aliases" text[] DEFAULT '{}'::text[] NOT NULL,
  "type" text DEFAULT 'university' NOT NULL,
  "parent_id" uuid,
  "country_code" text DEFAULT 'IN' NOT NULL,
  "region" text,
  "city" text,
  "lat" double precision,
  "lng" double precision,
  "tz" text DEFAULT 'Asia/Kolkata' NOT NULL,
  "logo_key" text,
  "website" text,
  "ror_id" text,
  "openalex_id" text,
  "wikidata_id" text,
  "aishe_code" text,
  "status" text DEFAULT 'seeded' NOT NULL,
  "member_count" integer DEFAULT 0 NOT NULL,
  "unlock_threshold" integer DEFAULT 10 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "campuses_country_city_idx" ON "campuses" ("country_code", "city");
CREATE INDEX IF NOT EXISTS "campuses_status_members_idx" ON "campuses" ("status", "member_count" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "campuses_ror_id_uidx" ON "campuses" ("ror_id") WHERE "ror_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "campuses_openalex_id_uidx" ON "campuses" ("openalex_id") WHERE "openalex_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "campuses_aishe_code_uidx" ON "campuses" ("aishe_code") WHERE "aishe_code" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "campuses_search_trgm_idx" ON "campuses" USING gin (
  (coalesce("name", '') || ' ' || coalesce("short_name", '') || ' ' || bbhub_immutable_array_to_string("aliases")) gin_trgm_ops
);

CREATE TABLE IF NOT EXISTS "campus_domains" (
  "domain" text PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "kind" text DEFAULT 'student' NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "source" text DEFAULT 'hipo' NOT NULL,
  "otp_verified_count" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "campus_domains_campus_idx" ON "campus_domains" ("campus_id", "status");

CREATE TABLE IF NOT EXISTS "campus_overrides" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "field" text NOT NULL,
  "value" jsonb NOT NULL,
  "editor_id" uuid NOT NULL,
  "at" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "campus_overrides_campus_field_uidx" ON "campus_overrides" ("campus_id", "field");

CREATE TABLE IF NOT EXISTS "campus_modules" (
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "module_key" text NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("campus_id", "module_key")
);

CREATE TABLE IF NOT EXISTS "preset_avatars" (
  "id" text PRIMARY KEY NOT NULL,
  "label" text NOT NULL,
  "image_url" text NOT NULL,
  "category" text DEFAULT 'campus' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL
);

CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY NOT NULL,
  "email_hmac" text NOT NULL UNIQUE,
  "handle" citext UNIQUE,
  "avatar_id" text REFERENCES "preset_avatars"("id"),
  "role" text DEFAULT 'user' NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "trust_level" integer DEFAULT 0 NOT NULL,
  "karma" integer DEFAULT 0 NOT NULL,
  "is_official" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL UNIQUE,
  "ip_hash" text,
  "user_agent" text,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "sessions_user_idx" ON "sessions" ("user_id");

CREATE TABLE IF NOT EXISTS "otp_challenges" (
  "id" uuid PRIMARY KEY NOT NULL,
  "email_hmac" text NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "domain" text NOT NULL,
  "code_hash" text NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "locked_until" timestamptz,
  "expires_at" timestamptz NOT NULL,
  "consumed_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "otp_challenges_hmac_idx" ON "otp_challenges" ("email_hmac", "created_at");

CREATE TABLE IF NOT EXISTS "memberships" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "method" text DEFAULT 'email' NOT NULL,
  "kind" text DEFAULT 'student' NOT NULL,
  "verified_at" timestamptz DEFAULT now() NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "vouch_restricted_until" timestamptz,
  "is_primary" boolean DEFAULT true NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "memberships_user_campus_uidx" ON "memberships" ("user_id", "campus_id");
CREATE INDEX IF NOT EXISTS "memberships_campus_idx" ON "memberships" ("campus_id");

CREATE TABLE IF NOT EXISTS "verification_requests" (
  "id" uuid PRIMARY KEY NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "method" text NOT NULL,
  "evidence_key" text,
  "proposed_domain" text,
  "vouch_approvals" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  "note" text,
  "status" text DEFAULT 'pending' NOT NULL,
  "reviewer_id" uuid,
  "review_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "decided_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "verification_requests_status_idx" ON "verification_requests" ("status", "campus_id");

CREATE TABLE IF NOT EXISTS "posts" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "author_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "as_handle" boolean DEFAULT false NOT NULL,
  "kind" text DEFAULT 'text' NOT NULL,
  "module_key" text,
  "title" text,
  "body" text NOT NULL,
  "poll_options" jsonb,
  "media_count" integer DEFAULT 0 NOT NULL,
  "up" integer DEFAULT 1 NOT NULL,
  "down" integer DEFAULT 0 NOT NULL,
  "hot" double precision DEFAULT 0 NOT NULL,
  "comment_count" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'visible' NOT NULL,
  "moderation_flags" jsonb,
  "idempotency_key" text,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "posts_campus_id_visible_idx" ON "posts" ("campus_id", "id" DESC) WHERE "status" = 'visible';
CREATE INDEX IF NOT EXISTS "posts_campus_hot_visible_idx" ON "posts" ("campus_id", "hot" DESC) WHERE "status" = 'visible';
CREATE INDEX IF NOT EXISTS "posts_author_idx" ON "posts" ("author_id");
CREATE UNIQUE INDEX IF NOT EXISTS "posts_author_idempotency_uidx" ON "posts" ("author_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "post_media" (
  "id" uuid PRIMARY KEY NOT NULL,
  "post_id" uuid NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "key_base" text NOT NULL,
  "width" integer NOT NULL,
  "height" integer NOT NULL,
  "thumbhash" text,
  "bytes" integer NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "post_media_post_idx" ON "post_media" ("post_id");

CREATE TABLE IF NOT EXISTS "comments" (
  "id" uuid PRIMARY KEY NOT NULL,
  "post_id" uuid NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "parent_id" uuid,
  "author_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "as_handle" boolean DEFAULT false NOT NULL,
  "body" text NOT NULL,
  "up" integer DEFAULT 1 NOT NULL,
  "down" integer DEFAULT 0 NOT NULL,
  "depth" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'visible' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "comments_post_visible_idx" ON "comments" ("post_id", "created_at") WHERE "status" = 'visible';
CREATE INDEX IF NOT EXISTS "comments_author_idx" ON "comments" ("author_id");

CREATE TABLE IF NOT EXISTS "votes" (
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "target_type" text NOT NULL,
  "target_id" uuid NOT NULL,
  "value" integer NOT NULL,
  "weight" real DEFAULT 1 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("user_id", "target_type", "target_id")
);
CREATE INDEX IF NOT EXISTS "votes_target_idx" ON "votes" ("target_type", "target_id");

CREATE TABLE IF NOT EXISTS "reports" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "target_type" text NOT NULL,
  "target_id" uuid NOT NULL,
  "reporter_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "reason" text NOT NULL,
  "detail" text,
  "weight" real DEFAULT 1 NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "handled_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "handled_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "reports_campus_status_idx" ON "reports" ("campus_id", "status");

CREATE TABLE IF NOT EXISTS "drops" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid REFERENCES "campuses"("id") ON DELETE CASCADE,
  "question" text NOT NULL,
  "opens_at" timestamptz NOT NULL,
  "closes_at" timestamptz NOT NULL,
  "crown_comment_id" uuid,
  "crown_post_id" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "drops_campus_opens_idx" ON "drops" ("campus_id", "opens_at" DESC);

CREATE TABLE IF NOT EXISTS "top10_snapshots" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid REFERENCES "campuses"("id") ON DELETE CASCADE,
  "country_code" text,
  "date" text NOT NULL,
  "post_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "top10_campus_country_date_uidx" ON "top10_snapshots" ("campus_id", "country_code", "date");

CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" uuid PRIMARY KEY NOT NULL,
  "actor_id" uuid NOT NULL,
  "action" text NOT NULL,
  "target_type" text NOT NULL,
  "target_id" text NOT NULL,
  "before" jsonb,
  "after" jsonb,
  "reason" text NOT NULL,
  "ip_hash" text,
  "at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "audit_log_at_idx" ON "audit_log" ("at" DESC);

CREATE TABLE IF NOT EXISTS "mess_items" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "meal_slot" text NOT NULL,
  "name" text NOT NULL,
  "serve_date" text NOT NULL,
  "avg_rating" real DEFAULT 0 NOT NULL,
  "rating_count" integer DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "mess_items_campus_date_idx" ON "mess_items" ("campus_id", "serve_date");

CREATE TABLE IF NOT EXISTS "mess_ratings" (
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "item_id" uuid NOT NULL REFERENCES "mess_items"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "rating" integer NOT NULL,
  "note" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("item_id", "user_id")
);

CREATE TABLE IF NOT EXISTS "wordle_results" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "game_date" text NOT NULL,
  "guesses" integer NOT NULL,
  "solved" boolean DEFAULT false NOT NULL,
  "grid" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "wordle_campus_user_date_uidx" ON "wordle_results" ("campus_id", "user_id", "game_date");

CREATE TABLE IF NOT EXISTS "hostel_points" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "hostel_name" text NOT NULL,
  "points" integer DEFAULT 0 NOT NULL,
  "week_key" text NOT NULL,
  "reason" text NOT NULL,
  "awarded_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "hostel_points_campus_week_idx" ON "hostel_points" ("campus_id", "week_key");

CREATE TABLE IF NOT EXISTS "issue_updates" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "post_id" uuid NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "status" text NOT NULL,
  "note" text NOT NULL,
  "actor_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "issue_updates_post_idx" ON "issue_updates" ("post_id", "created_at");

CREATE TABLE IF NOT EXISTS "qna_questions" (
  "id" uuid PRIMARY KEY NOT NULL,
  "campus_id" uuid NOT NULL REFERENCES "campuses"("id") ON DELETE CASCADE,
  "question" text NOT NULL,
  "applicant_label" text DEFAULT 'Prospective student' NOT NULL,
  "answer_count" integer DEFAULT 0 NOT NULL,
  "top_answer_post_id" uuid,
  "status" text DEFAULT 'visible' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "qna_campus_idx" ON "qna_questions" ("campus_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "staging_campuses" (
  "id" uuid PRIMARY KEY NOT NULL,
  "source" text NOT NULL,
  "external_id" text NOT NULL,
  "raw_name" text NOT NULL,
  "country_code" text DEFAULT 'IN' NOT NULL,
  "city" text,
  "domains" text[] DEFAULT '{}'::text[] NOT NULL,
  "payload" jsonb NOT NULL,
  "imported_at" timestamptz DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "staging_source_ext_uidx" ON "staging_campuses" ("source", "external_id");

CREATE TABLE IF NOT EXISTS "campus_fuzzy_queue" (
  "id" uuid PRIMARY KEY NOT NULL,
  "staging_id" uuid NOT NULL REFERENCES "staging_campuses"("id") ON DELETE CASCADE,
  "candidate_campus_id" uuid REFERENCES "campuses"("id") ON DELETE SET NULL,
  "similarity" real DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "reviewed_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "campus_fuzzy_status_idx" ON "campus_fuzzy_queue" ("status");

-- ---------------------------------------------------------------------------
-- Row-Level Security (RLS) defence-in-depth
-- ---------------------------------------------------------------------------

ALTER TABLE "posts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "verification_requests" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "posts_public_read" ON "posts";
CREATE POLICY "posts_public_read" ON "posts"
  FOR SELECT
  USING (
    "status" = 'visible'
    OR current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod')
    OR "author_id"::text = nullif(current_setting('app.user_id', true), '')
  );

DROP POLICY IF EXISTS "posts_campus_write" ON "posts";
CREATE POLICY "posts_campus_write" ON "posts"
  FOR INSERT
  WITH CHECK (
    current_setting('app.role', true) IN ('super_admin', 'staff')
    OR (
      "author_id"::text = nullif(current_setting('app.user_id', true), '')
      AND "campus_id"::text = nullif(current_setting('app.campus_id', true), '')
    )
  );

DROP POLICY IF EXISTS "comments_public_read" ON "comments";
CREATE POLICY "comments_public_read" ON "comments"
  FOR SELECT
  USING (
    "status" = 'visible'
    OR current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod')
    OR "author_id"::text = nullif(current_setting('app.user_id', true), '')
  );

DROP POLICY IF EXISTS "memberships_owner_or_admin" ON "memberships";
CREATE POLICY "memberships_owner_or_admin" ON "memberships"
  FOR SELECT
  USING (
    "user_id"::text = nullif(current_setting('app.user_id', true), '')
    OR current_setting('app.role', true) IN ('super_admin', 'staff', 'campus_mod')
  );

DROP POLICY IF EXISTS "verification_owner_or_mod" ON "verification_requests";
CREATE POLICY "verification_owner_or_mod" ON "verification_requests"
  FOR SELECT
  USING (
    "user_id"::text = nullif(current_setting('app.user_id', true), '')
    OR current_setting('app.role', true) IN ('super_admin', 'staff')
    OR (
      current_setting('app.role', true) = 'campus_mod'
      AND "campus_id"::text = nullif(current_setting('app.campus_id', true), '')
    )
  );
