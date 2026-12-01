import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/** A Drizzle database on either driver; the repositories only use what both have. */
export type Database = PgDatabase<PgQueryResultHKT>;

const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));
/** `<repo root>/data/pglite` (gitignored), wherever the API is started from. */
export const DEFAULT_PGLITE_DIR = fileURLToPath(
  new URL('../../../../data/pglite', import.meta.url),
);

/**
 * Open the database named by `DATABASE_URL` and apply the pending migrations:
 * - unset: PGlite stored in `pgliteDir` (default `data/pglite`), so local data survives restarts;
 * - `memory://`: PGlite in memory (tests);
 * - anything else: a Postgres connection string (Neon in production).
 */
export async function createDatabase(
  databaseUrl?: string,
  pgliteDir = DEFAULT_PGLITE_DIR,
): Promise<{ db: Database; close(): Promise<void> }> {
  if (databaseUrl && databaseUrl !== 'memory://') {
    // `onnotice`: don't log Postgres notices such as "schema already exists" from the migrator.
    const client = postgres(databaseUrl, { onnotice: () => {} });
    const db = drizzlePostgres(client);
    await migratePostgres(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, close: () => client.end() };
  }

  // PGlite creates its own folder but not the missing parents (`data/`).
  if (!databaseUrl) mkdirSync(pgliteDir, { recursive: true });
  const client = new PGlite(databaseUrl ?? pgliteDir);
  const db = drizzlePglite(client);
  await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, close: () => client.close() };
}
