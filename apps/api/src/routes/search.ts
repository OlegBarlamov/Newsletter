import { SearchQuerySchema, SearchResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { withArticleFlags } from '../services/articleFlags';

export const searchRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  app.get(
    '/search',
    { schema: { querystring: SearchQuerySchema, response: { 200: SearchResponseSchema } } },
    async (req) => {
      const page = await deps.searchService.search(req.query);
      // Flags are looked up per page, so they reflect the current state.
      return { ...page, results: await withArticleFlags(page.results, deps.repositories) };
    },
  );
};
