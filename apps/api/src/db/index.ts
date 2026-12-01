import type { Config } from '../config';
import { createInMemoryRepositories } from '../repositories/inMemory';
import type { Repositories } from '../repositories/types';

/** Where PGlite keeps its files when `DATABASE_URL` is unset (relative to the repo root). */
export const DEFAULT_PGLITE_DIR = 'data/pglite';

export interface Database {
  repositories: Repositories;
  /** Close connections; called when the app shuts down. */
  close(): Promise<void>;
}

/**
 * `DATABASE_URL` set: Postgres through postgres.js (Neon in production). Unset: embedded PGlite
 * at `DEFAULT_PGLITE_DIR`. Track A implements both with Drizzle; until then this returns the
 * in-memory repositories, so data does not survive a restart.
 */
export async function createDatabase(_config: Pick<Config, 'DATABASE_URL'>): Promise<Database> {
  return { repositories: createInMemoryRepositories(), close: async () => {} };
}
