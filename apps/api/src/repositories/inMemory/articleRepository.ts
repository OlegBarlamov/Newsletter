import type {
  ArticleRecord,
  ArticleRepository,
  ArticleSearchFilter,
  NewArticle,
  PageRequest,
} from '../types';
import { paginateInMemory } from './paginate';
import { InMemoryTable } from './table';

export class InMemoryArticleRepository implements ArticleRepository {
  readonly table = new InMemoryTable<ArticleRecord>();

  /** `hasAnalysis` lets `pruneUnanalyzed` see the analyses table (a join in SQL). */
  constructor(private readonly hasAnalysis: (articleId: string) => boolean = () => false) {}

  async upsertByNormalizedUrl(article: NewArticle) {
    const existing = this.table.find((a) => a.urlNormalized === article.urlNormalized);
    return existing
      ? this.table.replace({ ...article, id: existing.id })
      : this.table.insert(article);
  }

  async getById(id: string) {
    return this.table.get(id);
  }

  async findByNormalizedUrl(urlNormalized: string) {
    return this.table.find((a) => a.urlNormalized === urlNormalized);
  }

  async insertManyIgnoreExisting(articles: NewArticle[]) {
    let inserted = 0;
    for (const article of articles) {
      if (this.table.find((a) => a.urlNormalized === article.urlNormalized)) continue;
      this.table.insert(article);
      inserted++;
    }
    return inserted;
  }

  /** Substring stand-in for full-text search: every term must appear in the title or snippet. */
  async search({ q, since }: ArticleSearchFilter, page: PageRequest) {
    const terms = (q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const matches = [...this.table.values()].filter((a) => {
      if (a.sortAt < since) return false;
      const haystack = `${a.title} ${a.snippet ?? ''}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
    return paginateInMemory(matches, (a) => ({ at: a.sortAt, id: a.id }), page);
  }

  async pruneUnanalyzed(before: string) {
    const doomed = [...this.table.values()].filter(
      (a) => a.sortAt < before && !this.hasAnalysis(a.id),
    );
    for (const article of doomed) this.table.delete(article.id);
    return doomed.length;
  }
}
