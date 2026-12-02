import { config as loadEnv } from "dotenv";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

loadEnv({ path: join(import.meta.dirname, "../../../.env") });
loadEnv();

const url =
  process.env.DATABASE_URL ?? "postgresql://bbhub_admin:bbhub-admin-local@localhost:5432/bbhub";
const migrationsDir = join(import.meta.dirname, "..", "src", "migrations");

const sql = postgres(url, { max: 1 });

try {
  await sql`
    CREATE TABLE IF NOT EXISTS _bbhub_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  const appliedRows = await sql`SELECT filename FROM _bbhub_migrations`;
  const applied = new Set(appliedRows.map((r) => r.filename));

  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) {
      console.log(`[db:migrate] Already applied: ${file}`);
      continue;
    }
    const content = await readFile(join(migrationsDir, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(content);
      await tx`INSERT INTO _bbhub_migrations (filename) VALUES (${file})`;
    });
    console.log(`[db:migrate] Applied: ${file}`);
  }

  // Ensure bbhub_app can access newly created tables when running under local Docker
  await sql.unsafe(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bbhub_app') THEN
        GRANT USAGE ON SCHEMA public TO bbhub_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bbhub_app;
      END IF;
    END
    $$;
  `);
} finally {
  await sql.end();
}
