import type { Analysis, SentimentLabel } from '@news-insight/shared';
import type { ArticleRecord, InMemoryArticleRepository } from './articleRepository';

/** `analyses` row: at most one per article. */
export interface AnalysisRecord {
  id: string;
  articleId: string;
  tldr: string;
  keyPoints: string[];
  sentimentLabel: SentimentLabel;
  sentimentScore: number;
  sentimentRationale: string;
  inputTruncated: boolean;
  llmProvider: string;
  llmModel: string;
  /** ISO 8601. */
  createdAt: string;
}

export type NewAnalysis = Omit<AnalysisRecord, 'id'>;

/** History filters. `q` matches the article title or the TL;DR, case-insensitive. */
export interface AnalysisFilter {
  q?: string;
  sentiment?: SentimentLabel;
  sourceId?: string;
}

/** Reads return the API `Analysis` (the analysis joined with its article). */
export interface AnalysisRepository {
  /** Insert, or return the existing analysis for `articleId` unchanged (`created: false`). */
  insertIfAbsent(analysis: NewAnalysis): Promise<{ analysis: Analysis; created: boolean }>;
  getById(id: string): Promise<Analysis | null>;
  findByArticleId(articleId: string): Promise<Analysis | null>;
  /** Newest first. */
  list(filter: AnalysisFilter, page: { offset: number; limit: number }): Promise<Analysis[]>;
  /** Normalized URL -> analysis id, for the URLs that have been analyzed (search-result flags). */
  findIdsByNormalizedUrls(urlsNormalized: string[]): Promise<Map<string, string>>;
}

export function toAnalysis(analysis: AnalysisRecord, article: ArticleRecord): Analysis {
  return {
    id: analysis.id,
    tldr: analysis.tldr,
    keyPoints: analysis.keyPoints,
    sentiment: {
      label: analysis.sentimentLabel,
      score: analysis.sentimentScore,
      rationale: analysis.sentimentRationale,
    },
    article: {
      url: article.url,
      title: article.title,
      sourceId: article.sourceId,
      outlet: article.outlet,
      publishedAt: article.publishedAt,
      snippet: article.snippet,
    },
    contentStatus: article.contentStatus,
    inputTruncated: analysis.inputTruncated,
    llmProvider: analysis.llmProvider,
    llmModel: analysis.llmModel,
    createdAt: analysis.createdAt,
  };
}

export class InMemoryAnalysisRepository implements AnalysisRepository {
  /** In insertion order, i.e. oldest first. */
  private readonly rows: AnalysisRecord[] = [];

  constructor(private readonly articles: InMemoryArticleRepository) {}

  async insertIfAbsent(analysis: NewAnalysis) {
    const existing = this.rows.find((a) => a.articleId === analysis.articleId);
    if (existing) return { analysis: this.join(existing), created: false };
    const record = { ...analysis, id: String(this.rows.length + 1) };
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

  async list({ q, sentiment, sourceId }: AnalysisFilter, page: { offset: number; limit: number }) {
    const text = q?.toLowerCase();
    return [...this.rows]
      .reverse()
      .map((a) => this.join(a))
      .filter(
        (a) =>
          (!sentiment || a.sentiment.label === sentiment) &&
          (!sourceId || a.article.sourceId === sourceId) &&
          (!text ||
            a.article.title.toLowerCase().includes(text) ||
            a.tldr.toLowerCase().includes(text)),
      )
      .slice(page.offset, page.offset + page.limit);
  }

  async findIdsByNormalizedUrls(urlsNormalized: string[]) {
    const wanted = new Set(urlsNormalized);
    const ids = new Map<string, string>();
    for (const analysis of this.rows) {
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
