/**
 * `npm run db:migrate`: apply the migrations to `DATABASE_URL` (unset = the Docker database) and
 * exit. The API also applies them on startup, so this is optional.
 */
import { loadConfig } from '../config';
import { createDatabase } from './index';

const database = await createDatabase(loadConfig().DATABASE_URL);
await database.close();
console.log('db:migrate: migrations applied.');
