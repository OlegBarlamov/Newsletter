import { HealthResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';

export const healthRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  app.get('/health', { schema: { response: { 200: HealthResponseSchema } } }, async () => ({
    status: 'ok' as const,
    llm: deps.analysisService.llm,
    sources: deps.searchService
      .listSources()
      .filter((s) => s.enabled)
      .map((s) => s.id),
  }));
};
