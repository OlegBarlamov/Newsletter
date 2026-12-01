import type { HealthResponse } from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';

export const healthRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  app.get('/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    llm: { provider: deps.llm.provider, model: deps.llm.model },
    sources: [deps.source.id],
  }));
};
