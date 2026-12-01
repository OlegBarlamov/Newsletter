import type { Analysis, AnalysisResult, SentimentLabel } from '@news-insight/shared';
import type { ArticleRecord, InMemoryArticleRepository } from './articleRepository';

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

export class InMemoryAnalysisRepository implements AnalysisRepository {
  /** Oldest first. */
  private readonly rows: AnalysisRecord[] = [];
  private nextId = 1;

  constructor(private readonly articles: InMemoryArticleRepository) {}

  async save(analysis: NewAnalysis) {
    const index = this.rows.findIndex((a) => a.articleId === analysis.articleId);
    const existing = this.rows[index];
    if (existing?.result) return { analysis: this.join(existing), created: false };

    if (existing) {
      // Replace a row without a result, keeping its id. It moves to the top of the history.
      this.rows.splice(index, 1);
    }
    const record = { ...analysis, id: existing?.id ?? String(this.nextId++) };
    this.rows.push(record);
    return { analysis: this.join(record), created: true };
  }

  async getById(id: string) {
    const found = this.rows.find((a) => a.id === id);
    return found ? this.join(found) : null;
  }

  async findByArticleId(articleId: string) {
    const found = this.rows.find((a) => a.articleId === articleId);
    return found ? this.join(found) : null;
  }

  async list({ q, sentiment }: AnalysisFilter, page: { offset: number; limit: number }) {
    const text = q?.toLowerCase();
    return [...this.rows]
      .reverse()
      .map((a) => this.join(a))
      .filter(
        (a) =>
          (!sentiment || a.result?.sentiment.label === sentiment) &&
          (!text ||
            a.article.title.toLowerCase().includes(text) ||
            Boolean(a.result?.tldr.toLowerCase().includes(text))),
      )
      .slice(page.offset, page.offset + page.limit);
  }

  async findIdsByNormalizedUrls(urlsNormalized: string[]) {
    const wanted = new Set(urlsNormalized);
    const ids = new Map<string, string>();
    for (const analysis of this.rows) {
      if (!analysis.result) continue;
      const url = this.article(analysis).urlNormalized;
      if (wanted.has(url)) ids.set(url, analysis.id);
    }
    return ids;
  }

  private article(analysis: AnalysisRecord): ArticleRecord {
    const article = this.articles.byId.get(analysis.articleId);
    if (!article) throw new Error(`Analysis ${analysis.id} has no article`);
    return article;
  }

  private join(analysis: AnalysisRecord): Analysis {
    return toAnalysis(analysis, this.article(analysis));
  }
}
