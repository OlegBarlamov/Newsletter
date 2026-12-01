import type {
  AnalysisFilter,
  AnalysisRecord,
  AnalysisRepository,
  AnalysisWithArticle,
  NewAnalysis,
  PageRequest,
} from '../types';
import type { InMemoryArticleRepository } from './articleRepository';
import { paginateInMemory } from './paginate';
import { InMemoryTable } from './table';

export class InMemoryAnalysisRepository implements AnalysisRepository {
  readonly table = new InMemoryTable<AnalysisRecord>();

  /** Reads join against the article table, like the SQL implementation does. */
  constructor(private readonly articles: InMemoryArticleRepository) {}

  async insertIfAbsent(analysis: NewAnalysis) {
    const existing = this.table.find((a) => a.articleId === analysis.articleId);
    if (existing) return { record: existing, created: false };
    if (!this.articles.table.get(analysis.articleId)) {
      throw new Error(`Article ${analysis.articleId} does not exist`); // foreign key
    }
    const record = this.table.insert({ ...analysis, keyPoints: [...analysis.keyPoints] });
    return { record, created: true };
  }

  async getById(id: string) {
    const analysis = this.table.get(id);
    return analysis ? this.withArticle(analysis) : null;
  }

  async findByArticleId(articleId: string) {
    return this.table.find((a) => a.articleId === articleId);
  }

  async list(filter: AnalysisFilter, page: PageRequest) {
    const text = filter.q?.toLowerCase();
    const matches = [...this.table.values()]
      .map((a) => this.withArticle(a))
      .filter(({ analysis }) => !filter.sentiment || analysis.sentimentLabel === filter.sentiment)
      .filter(({ article }) => !filter.sourceId || article.sourceId === filter.sourceId)
      .filter(
        ({ analysis, article }) =>
          !text ||
          article.title.toLowerCase().includes(text) ||
          analysis.tldr.toLowerCase().includes(text),
      );
    return paginateInMemory(
      matches,
      ({ analysis }) => ({ at: analysis.createdAt, id: analysis.id }),
      page,
    );
  }

  async findIdsByNormalizedUrls(urlsNormalized: string[]) {
    const wanted = new Set(urlsNormalized);
    const ids = new Map<string, string>();
    for (const analysis of this.table.values()) {
      const { article } = this.withArticle(analysis);
      if (wanted.has(article.urlNormalized)) ids.set(article.urlNormalized, analysis.id);
    }
    return ids;
  }

  private withArticle(analysis: AnalysisRecord): AnalysisWithArticle {
    const article = this.articles.table.get(analysis.articleId);
    if (!article) throw new Error(`Analysis ${analysis.id} has no article`);
    return { analysis, article };
  }
}
