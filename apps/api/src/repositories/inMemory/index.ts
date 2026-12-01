import type { Repositories, RepositorySet } from '../types';
import { InMemoryAnalysisRepository } from './analysisRepository';
import { InMemoryArticleRepository } from './articleRepository';
import { InMemorySourceStatusRepository } from './sourceStatusRepository';

/**
 * In-memory repositories (tests and the default dev setup until track A). `transaction` snapshots
 * every table and restores them if `fn` throws. It is not isolated: writes made outside the
 * transaction while it is running would be rolled back too, which is fine for a single process
 * with short transactions and no awaits on I/O inside them.
 */
export function createInMemoryRepositories(): Repositories {
  const articles: InMemoryArticleRepository = new InMemoryArticleRepository(
    (articleId: string): boolean => analyses.table.find((a) => a.articleId === articleId) !== null,
  );
  const analyses = new InMemoryAnalysisRepository(articles);
  const sourceStatus = new InMemorySourceStatusRepository();
  const repos: RepositorySet = { articles, analyses, sourceStatus };

  return {
    ...repos,
    async transaction(fn) {
      const restores = [articles.table, analyses.table, sourceStatus].map((t) => t.snapshot());
      try {
        return await fn(repos);
      } catch (err) {
        for (const restore of restores) restore();
        throw err;
      }
    },
  };
}
