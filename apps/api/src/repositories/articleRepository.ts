import type { ArticleRef, ContentStatus } from '@news-insight/shared';
import { eq } from 'drizzle-orm';
import type { Database } from '../db';
import { articles } from '../db/schema';

/** `articles` row: one per normalized URL. Only analyzed articles are stored. */
export interface ArticleRecord extends ArticleRef {
  id: string;
  urlNormalized: string;
  /** The extracted text (sent to the LLM when `contentStatus` is `full`). Never returned by the API. */
  contentText: string;
  contentStatus: ContentStatus;
  /** ISO 8601. */
  fetchedAt: string;
}

export type NewArticle = Omit<ArticleRecord, 'id'>;

export interface ArticleRepository {
  /** Insert, or overwrite the existing row with the same `urlNormalized` (keeping its id). */
  upsertByNormalizedUrl(article: NewArticle): Promise<ArticleRecord>;
  findByNormalizedUrl(urlNormalized: string): Promise<ArticleRecord | null>;
}

/** Database row -> record (timestamps as ISO 8601 strings). */
export function toArticleRecord(row: typeof articles.$inferSelect): ArticleRecord {
  return {
    ...row,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    fetchedAt: row.fetchedAt.toISOString(),
  };
}

export class DrizzleArticleRepository implements ArticleRepository {
  constructor(private readonly db: Database) {}

  async upsertByNormalizedUrl(article: NewArticle) {
    const values = {
      ...article,
      publishedAt: article.publishedAt ? new Date(article.publishedAt) : null,
      fetchedAt: new Date(article.fetchedAt),
    };
    const [row] = await this.db
      .insert(articles)
      .values(values)
      .onConflictDoUpdate({ target: articles.urlNormalized, set: values })
      .returning();
    return toArticleRecord(row!);
  }

  async findByNormalizedUrl(urlNormalized: string) {
    const [row] = await this.db
      .select()
      .from(articles)
      .where(eq(articles.urlNormalized, urlNormalized));
    return row ? toArticleRecord(row) : null;
  }
}
