import type { ArticleRecord, ArticleRepository, NewArticle } from '../types';
import { InMemoryTable } from './table';

export class InMemoryArticleRepository implements ArticleRepository {
  readonly table = new InMemoryTable<ArticleRecord>();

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
}
