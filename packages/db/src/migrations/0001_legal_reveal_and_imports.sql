CREATE TABLE IF NOT EXISTS "campus_import_runs" (
  "id" uuid PRIMARY KEY NOT NULL,
  "source" text NOT NULL,
  "mode" text DEFAULT 'dry_run' NOT NULL,
  "raw_archive_key" text,
  "summary" jsonb NOT NULL,
  "actor_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "legal_reveal_requests" (
  "id" uuid PRIMARY KEY NOT NULL,
  "target_type" text NOT NULL,
  "target_id" uuid NOT NULL,
  "requested_by" uuid NOT NULL,
  "approved_by" uuid,
  "legal_reference" text NOT NULL,
  "reason" text NOT NULL,
  "status" text DEFAULT 'pending_second_admin' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "decided_at" timestamptz
);
