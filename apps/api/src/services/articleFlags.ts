import type { ArticleRef } from '@news-insight/shared';
import { normalizeUrl } from '../lib/url';
import type { RepositorySet } from '../repositories/types';

/** Attach `analysisId` / `readingListId` to articles by normalized URL (one lookup each per page). */
export async function withArticleFlags<T extends Pick<ArticleRef, 'url'>>(
  articles: T[],
  repos: Pick<RepositorySet, 'analyses' | 'readingList'>,
): Promise<(T & { analysisId?: string; readingListId?: string })[]> {
  const keys = articles.map((a) => normalizeUrl(a.url));
  const [analysisIds, readingListIds] = await Promise.all([
    repos.analyses.findIdsByNormalizedUrls(keys),
    repos.readingList.findIdsByNormalizedUrls(keys),
  ]);
  return articles.map((article, i) => {
    const analysisId = analysisIds.get(keys[i]!);
    const readingListId = readingListIds.get(keys[i]!);
    return {
      ...article,
      ...(analysisId && { analysisId }),
      ...(readingListId && { readingListId }),
    };
  });
}
