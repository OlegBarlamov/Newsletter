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

/**
 * Open the database named by `DATABASE_URL` and apply the pending migrations:
 * - `memory://`: PGlite in memory (tests, so they don't need Docker);
 * - anything else: a Postgres connection string (the Docker database locally, Render Postgres in production).
 */
export async function createDatabase(
  databaseUrl: string,
): Promise<{ db: Database; close(): Promise<void> }> {
  if (databaseUrl === 'memory://') {
    const client = new PGlite();
    const db = drizzlePglite(client);
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, close: () => client.close() };
  }

  // `onnotice`: don't log Postgres notices such as "schema already exists" from the migrator.
  const client = postgres(databaseUrl, { onnotice: () => {} });
  try {
    await client`select 1`;
  } catch (error) {
    await client.end();
    // Only the host and port: the URL holds the password.
    const { hostname, port } = new URL(databaseUrl);
    // A refused connection has an empty message and code `ECONNREFUSED`.
    const reason = (error as Error).message || (error as { code?: string }).code;
    // eslint-disable-next-line preserve-caught-error -- the reason is in the message; a `cause` prints a long dump.
    throw new Error(
      `Cannot connect to Postgres at ${hostname}:${port || 5432} (${reason}). ` +
        'Start it with "npm run db:up" or set DATABASE_URL.',
    );
  }
  const db = drizzlePostgres(client);
  await migratePostgres(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return { db, close: () => client.end() };
}
