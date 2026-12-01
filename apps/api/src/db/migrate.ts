/**
 * `npm run db:migrate`: apply the migrations to `DATABASE_URL` (unset = local PGlite) and exit.
 * `vercel-build` runs it. The API also applies them on startup, so locally this is optional.
 */
import { createDatabase } from './index';

const database = await createDatabase(process.env.DATABASE_URL?.trim() || undefined);
await database.close();
console.log('db:migrate: migrations applied.');
