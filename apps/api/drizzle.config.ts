import { defineConfig } from 'drizzle-kit';

/** `npm run db:generate`: write a migration for the changes in `src/db/schema.ts`. */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
