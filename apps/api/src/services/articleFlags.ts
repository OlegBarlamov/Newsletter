import type { ArticleRef } from '@news-insight/shared';
import { normalizeUrl } from '../lib/url';
import type { RepositorySet } from '../repositories/types';

/** Attach `analysisId` to articles by normalized URL (one lookup per page). */
export async function withArticleFlags<T extends Pick<ArticleRef, 'url'>>(
  articles: T[],
  repos: Pick<RepositorySet, 'analyses'>,
): Promise<(T & { analysisId?: string })[]> {
  const keys = articles.map((a) => normalizeUrl(a.url));
  const analysisIds = await repos.analyses.findIdsByNormalizedUrls(keys);
  return articles.map((article, i) => {
    const analysisId = analysisIds.get(keys[i]!);
    return analysisId ? { ...article, analysisId } : article;
  });
}
