import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export * from "./uuidv7.js";
export * as schema from "./schema/index.js";

export type BbhubDb = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __bbhubDb?: BbhubDb;
  __bbhubSql?: postgres.Sql;
};

export function createDb(connectionString: string): { db: BbhubDb; client: postgres.Sql } {
  const client = postgres(connectionString, {
    max: 10,
    prepare: false, // required for Cloudflare Hyperdrive / PgBouncer transaction pooling
  });
  const db = drizzle(client, { schema });
  return { db, client };
}

export function getDb(connectionString?: string): BbhubDb {
  const url =
    connectionString ??
    process.env.DATABASE_URL ??
    "postgresql://bbhub_admin:bbhub-admin-local@localhost:5432/bbhub";

  if (!globalForDb.__bbhubDb) {
    const { db, client } = createDb(url);
    globalForDb.__bbhubDb = db;
    globalForDb.__bbhubSql = client;
  }
  return globalForDb.__bbhubDb;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__bbhubSql) {
    await globalForDb.__bbhubSql.end({ timeout: 5 });
    globalForDb.__bbhubSql = undefined;
    globalForDb.__bbhubDb = undefined;
  }
}

/**
 * Sets transaction-local Postgres GUCs used by Row-Level Security policies
 * (`app.user_id`, `app.campus_id`, `app.role`) and runs `fn` inside a transaction.
 */
export async function withRlsContext<T>(
  db: BbhubDb,
  ctx: { userId?: string | null; campusId?: string | null; role?: string | null },
  fn: (tx: BbhubDb) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT
        set_config('app.user_id', ${ctx.userId ?? ""}, true),
        set_config('app.campus_id', ${ctx.campusId ?? ""}, true),
        set_config('app.role', ${ctx.role ?? "anon"}, true)`,
    );
    return fn(tx as unknown as BbhubDb);
  });
}
