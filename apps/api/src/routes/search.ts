import { type ArticleRef, SEARCH_LIMIT, type SearchResponse } from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';
import { apiError } from '../lib/errors';
import { signArticle } from '../lib/signature';
import { normalizeUrl } from '../lib/url';
import { parseSearchQuery } from '../lib/validate';
import { SourceError } from '../sources/types';

/** Live search against the news source; an empty `q` is the latest headlines. */
export const searchRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  const { source } = deps;

  app.get('/search', async (req): Promise<SearchResponse> => {
    const { q, before } = parseSearchQuery(req.query);
    let articles: ArticleRef[];
    try {
      articles = q
        ? await source.search(q, { limit: SEARCH_LIMIT, before })
        : await source.latest({ limit: SEARCH_LIMIT, before });
    } catch (err) {
      if (err instanceof SourceError) throw apiError('SOURCE_UNAVAILABLE', err.message);
      req.log.error({ err, sourceId: source.id }, 'News source failed');
      throw apiError('SOURCE_UNAVAILABLE', `${source.name} is unavailable. Try again later.`);
    }

    // Flag the articles that have been analyzed already.
    const urls = articles.map((a) => normalizeUrl(a.url));
    const analysisIds = await deps.repositories.analyses.findIdsByNormalizedUrls(urls);
    const secret = deps.config.ARTICLE_SIGNING_SECRET;
    const results = articles.map((article, i) => {
      const signed = { ...article, signature: signArticle(secret, article) };
      const analysisId = analysisIds.get(urls[i]!);
      return analysisId ? { ...signed, analysisId } : signed;
    });
    return { results, nextBefore: nextBefore(articles) };
  });
};

/**
 * The oldest `publishedAt` of a full page, so "Load more" asks for older articles; `null` when the
 * page was not full. Top headlines are ranked rather than sorted by time, so their next page may
 * skip a few stories published between the ones shown; that is fine here.
 */
function nextBefore(articles: ArticleRef[]): string | null {
  if (articles.length < SEARCH_LIMIT) return null;
  const dates = articles.flatMap((a) => (a.publishedAt ? [a.publishedAt] : [])).sort();
  return dates[0] ?? null;
}
