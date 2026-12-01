import { createInMemoryRepositories } from '../../src/repositories/inMemory';
import type { Repositories } from '../../src/repositories/types';

/**
 * Fresh, empty, isolated repositories for one test. In-memory for now; track A switches this to
 * the Drizzle repositories on an in-memory PGlite (migrated), so every test runs on Postgres.
 */
export async function createTestRepositories(): Promise<Repositories> {
  return createInMemoryRepositories();
}
