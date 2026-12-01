import type { Analysis, AnalysisResult, SentimentLabel } from '@news-insight/shared';
import { and, desc, eq, ilike, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { Database } from '../db';
import { analyses, articles } from '../db/schema';
import { type ArticleRecord, toArticleRecord } from './articleRepository';

/** `analyses` row: at most one per article. */
export interface AnalysisRecord {
  id: string;
  articleId: string;
  /** `null` when the full article text was not available, so the LLM was not called. */
  result: AnalysisResult | null;
  /** ISO 8601. */
  createdAt: string;
}

export type NewAnalysis = Omit<AnalysisRecord, 'id'>;

/** History filters. `q` matches the article title or the TL;DR, case-insensitive. */
export interface AnalysisFilter {
  q?: string;
  sentiment?: SentimentLabel;
}

/** Reads return the API `Analysis` (the analysis joined with its article). */
export interface AnalysisRepository {
  /**
   * Store the analysis for `articleId`. An existing row without a result is replaced (keeping its
   * id); an existing row with a result is kept and returned unchanged (`created: false`).
   */
  save(analysis: NewAnalysis): Promise<{ analysis: Analysis; created: boolean }>;
  getById(id: string): Promise<Analysis | null>;
  findByArticleId(articleId: string): Promise<Analysis | null>;
  /** Newest first. */
  list(filter: AnalysisFilter, page: { offset: number; limit: number }): Promise<Analysis[]>;
  /** Normalized URL -> analysis id, for the URLs that have an analysis with a result. */
  findIdsByNormalizedUrls(urlsNormalized: string[]): Promise<Map<string, string>>;
}

export function toAnalysis(analysis: AnalysisRecord, article: ArticleRecord): Analysis {
  return {
    id: analysis.id,
    article: {
      url: article.url,
      title: article.title,
      sourceId: article.sourceId,
      outlet: article.outlet,
      publishedAt: article.publishedAt,
      snippet: article.snippet,
    },
    contentStatus: article.contentStatus,
    result: analysis.result,
    createdAt: analysis.createdAt,
  };
}

/** A row of `selectJoined()`. */
interface JoinedRow {
  analyses: typeof analyses.$inferSelect;
  articles: typeof articles.$inferSelect;
}

function fromJoinedRow({ analyses: analysis, articles: article }: JoinedRow): Analysis {
  return toAnalysis(
    { ...analysis, createdAt: analysis.createdAt.toISOString() },
    toArticleRecord(article),
  );
}

/** Postgres rejects a malformed uuid, so such an id is simply not found. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `%text%` for `ilike`, with the LIKE wildcards in `text` matched literally. */
const containsPattern = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

export class DrizzleAnalysisRepository implements AnalysisRepository {
  constructor(private readonly db: Database) {}

  async save(analysis: NewAnalysis) {
    const createdAt = new Date(analysis.createdAt);
    // Only a row without a result is overwritten; otherwise nothing is returned.
    const [saved] = await this.db
      .insert(analyses)
      .values({ ...analysis, createdAt })
      .onConflictDoUpdate({
        target: analyses.articleId,
        set: { result: analysis.result, createdAt },
        setWhere: isNull(analyses.result),
      })
      .returning({ id: analyses.id });

    const stored = await this.findByArticleId(analysis.articleId);
    if (!stored) throw new Error(`Analysis of article ${analysis.articleId} was not saved`);
    return { analysis: stored, created: Boolean(saved) };
  }

  async getById(id: string) {
    if (!UUID.test(id)) return null;
    const [row] = await this.selectJoined().where(eq(analyses.id, id));
    return row ? fromJoinedRow(row) : null;
  }

  async findByArticleId(articleId: string) {
    const [row] = await this.selectJoined().where(eq(analyses.articleId, articleId));
    return row ? fromJoinedRow(row) : null;
  }

  async list({ q, sentiment }: AnalysisFilter, page: { offset: number; limit: number }) {
    const filters: SQL[] = [];
    if (q) {
      const pattern = containsPattern(q);
      filters.push(
        or(ilike(articles.title, pattern), ilike(sql`${analyses.result}->>'tldr'`, pattern))!,
      );
    }
    // A row without a result has no sentiment, so it never matches.
    if (sentiment) filters.push(sql`${analyses.result}->'sentiment'->>'label' = ${sentiment}`);

    const rows = await this.selectJoined()
      .where(and(...filters))
      .orderBy(desc(analyses.createdAt), desc(analyses.id))
      .offset(page.offset)
      .limit(page.limit);
    return rows.map(fromJoinedRow);
  }

  async findIdsByNormalizedUrls(urlsNormalized: string[]) {
    if (urlsNormalized.length === 0) return new Map<string, string>();
    const rows = await this.db
      .select({ url: articles.urlNormalized, id: analyses.id })
      .from(analyses)
      .innerJoin(articles, eq(analyses.articleId, articles.id))
      .where(and(inArray(articles.urlNormalized, urlsNormalized), isNotNull(analyses.result)));
    return new Map(rows.map((row) => [row.url, row.id]));
  }

  /** Analyses joined with their articles. */
  private selectJoined() {
    return this.db.select().from(analyses).innerJoin(articles, eq(analyses.articleId, articles.id));
  }
}
