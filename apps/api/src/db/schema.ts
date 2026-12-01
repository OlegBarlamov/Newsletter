/**
 * Drizzle schema. After changing it, run `npm run db:generate` and commit the new migration under
 * `apps/api/drizzle/`. The repositories convert the timestamps to ISO 8601 strings.
 */
import type { AnalysisResult, ContentStatus } from '@news-insight/shared';
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** One row per normalized URL; only analyzed articles are stored. */
export const articles = pgTable('articles', {
  id: uuid('id').primaryKey().defaultRandom(),
  url: text('url').notNull(),
  urlNormalized: text('url_normalized').notNull().unique(),
  title: text('title').notNull(),
  sourceId: text('source_id').notNull(),
  outlet: text('outlet').notNull(),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  snippet: text('snippet'),
  contentText: text('content_text').notNull(),
  contentStatus: text('content_status').$type<ContentStatus>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
});

/** At most one row per article. `result` is null when the article was not summarized. */
export const analyses = pgTable(
  'analyses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    articleId: uuid('article_id')
      .notNull()
      .unique()
      .references(() => articles.id, { onDelete: 'cascade' }),
    result: jsonb('result').$type<AnalysisResult>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [index('analyses_created_at_idx').on(table.createdAt)],
);
