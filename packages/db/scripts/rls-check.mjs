import { config as loadEnv } from "dotenv";
import assert from "node:assert/strict";
import { join } from "node:path";
import postgres from "postgres";

loadEnv({ path: join(import.meta.dirname, "../../../.env") });
loadEnv();

const url =
  process.env.APP_DATABASE_URL ?? "postgresql://bbhub_app:bbhub-app-local@localhost:5432/bbhub";
const adminUrl =
  process.env.DATABASE_URL ?? "postgresql://bbhub_admin:bbhub-admin-local@localhost:5432/bbhub";

const appSql = postgres(url, { max: 1 });
const adminSql = postgres(adminUrl, { max: 1 });

try {
  // Verify RLS is enabled on sensitive tables
  const rlsTables = await adminSql`
    SELECT relname, relrowsecurity
    FROM pg_class
    WHERE relname IN ('posts', 'comments', 'memberships', 'verification_requests')
  `;

  for (const row of rlsTables) {
    assert.equal(row.relrowsecurity, true, `RLS must be enabled on ${row.relname}`);
  }

  // Verify anon context cannot see held/removed posts or another user's memberships
  await appSql.begin(async (tx) => {
    await tx`SELECT set_config('app.role', 'anon', true), set_config('app.user_id', '', true)`;
    const heldPosts = await tx`SELECT id FROM posts WHERE status <> 'visible'`;
    assert.equal(heldPosts.length, 0, "Anon role must not read non-visible posts");

    const memberships = await tx`SELECT id FROM memberships`;
    assert.equal(memberships.length, 0, "Anon role must not read memberships");
  });

  console.log("[db:rls-check] Postgres RLS policies verified green.");
} finally {
  await appSql.end();
  await adminSql.end();
}
