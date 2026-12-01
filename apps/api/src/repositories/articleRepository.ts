import type { ArticleRef, ContentStatus } from '@news-insight/shared';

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

export class InMemoryArticleRepository implements ArticleRepository {
  readonly byId = new Map<string, ArticleRecord>();
  private nextId = 1;

  async upsertByNormalizedUrl(article: NewArticle) {
    const id = (await this.findByNormalizedUrl(article.urlNormalized))?.id ?? String(this.nextId++);
    const record = { ...article, id };
    this.byId.set(id, record);
    return record;
  }

  async findByNormalizedUrl(urlNormalized: string) {
    return [...this.byId.values()].find((a) => a.urlNormalized === urlNormalized) ?? null;
  }
}
