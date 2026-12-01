/**
 * `npm run db:migrate`: apply the migrations to `DATABASE_URL` (unset = the Docker database) and
 * exit. `vercel-build` runs it. The API also applies them on startup, so locally this is optional.
 */
import { loadConfig } from '../config';
import { createDatabase } from './index';

const database = await createDatabase(loadConfig().DATABASE_URL);
await database.close();
console.log('db:migrate: migrations applied.');
