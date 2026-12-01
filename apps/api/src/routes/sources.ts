import { SourcesResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';

export const sourcesRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  app.get('/sources', { schema: { response: { 200: SourcesResponseSchema } } }, async () => ({
    sources: deps.searchService.listSources(),
  }));
};
