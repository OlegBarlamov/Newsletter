import type { SourcesResponse } from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';

/** The configured news source (History source filter). */
export const sourcesRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  app.get('/sources', async (): Promise<SourcesResponse> => ({
    sources: [{ id: deps.source.id, name: deps.source.name }],
  }));
};
