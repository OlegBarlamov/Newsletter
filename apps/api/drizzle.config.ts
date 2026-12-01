import { defineConfig } from 'drizzle-kit';

/** `npm run db:generate` (track A fills in `src/db/schema.ts`). */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
