import { SearchQuerySchema, SearchResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { withArticleFlags } from '../services/articleFlags';
import { getSearchPage } from '../services/searchPagination';

export const searchRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  app.get(
    '/search',
    { schema: { querystring: SearchQuerySchema, response: { 200: SearchResponseSchema } } },
    async (req) => {
      const page = await getSearchPage(req.query, deps);
      // Flags are computed per page, so they reflect the current state, not the snapshot's.
      return { ...page, results: await withArticleFlags(page.results, deps.repositories) };
    },
  );
};
