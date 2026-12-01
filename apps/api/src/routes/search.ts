import { type ArticleRef, SEARCH_LIMIT, type SearchResponse } from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';
import { apiError } from '../lib/errors';
import { normalizeUrl } from '../lib/url';
import { parseSearchQuery } from '../lib/validate';
import { SourceError } from '../sources/types';

/** Live search against the news source; an empty `q` is the latest headlines. */
export const searchRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  const { source } = deps;

  app.get('/search', async (req): Promise<SearchResponse> => {
    const { q } = parseSearchQuery(req.query);
    let articles: ArticleRef[];
    try {
      articles = q
        ? await source.search(q, { limit: SEARCH_LIMIT })
        : await source.latest({ limit: SEARCH_LIMIT });
    } catch (err) {
      if (err instanceof SourceError) throw apiError('SOURCE_UNAVAILABLE', err.message);
      req.log.error({ err, sourceId: source.id }, 'News source failed');
      throw apiError('SOURCE_UNAVAILABLE', `${source.name} is unavailable. Try again later.`);
    }

    // Flag the articles that have been analyzed already.
    const urls = articles.map((a) => normalizeUrl(a.url));
    const analysisIds = await deps.repositories.analyses.findIdsByNormalizedUrls(urls);
    const results = articles.map((article, i) => {
      const analysisId = analysisIds.get(urls[i]!);
      return analysisId ? { ...article, analysisId } : article;
    });
    return { results };
  });
};
