import type { Repositories, RepositorySet } from '../types';
import { InMemoryAnalysisRepository } from './analysisRepository';
import { InMemoryArticleRepository } from './articleRepository';

/**
 * In-memory repositories (tests and the default dev setup). `transaction` snapshots both
 * tables and restores them if `fn` throws. It is not isolated: writes made outside the
 * transaction while it is running would be rolled back too, which is fine for a single process
 * with short transactions and no awaits on I/O inside them.
 */
export function createInMemoryRepositories(): Repositories {
  const articles = new InMemoryArticleRepository();
  const analyses = new InMemoryAnalysisRepository(articles);
  const repos: RepositorySet = { articles, analyses };

  return {
    ...repos,
    async transaction(fn) {
      const restores = [articles, analyses].map((r) => r.table.snapshot());
      try {
        return await fn(repos);
      } catch (err) {
        for (const restore of restores) restore();
        throw err;
      }
    },
  };
}
