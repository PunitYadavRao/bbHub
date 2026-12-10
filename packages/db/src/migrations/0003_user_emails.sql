-- ---------------------------------------------------------------------------
-- 0003: Sign-in email per account, encrypted, super admins only
--
-- Additive only. The API writes a row at every sign-in, so accounts created
-- before this migration appear here after their next sign-in (the email can't
-- be recovered from users.email_hmac).
--   * email_ciphertext: AES-256-GCM with EMAIL_ENCRYPTION_KEY, bound to user_id
--   * RLS: only a super_admin session may read it
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "user_emails" (
  "user_id" uuid PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "email_ciphertext" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);

-- RLS --------------------------------------------------------------------------
ALTER TABLE "user_emails" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_emails_super_admin_read" ON "user_emails";
CREATE POLICY "user_emails_super_admin_read" ON "user_emails"
  FOR SELECT
  USING (current_setting('app.role', true) = 'super_admin');
