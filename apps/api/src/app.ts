import type { ErrorResponse } from '@news-insight/shared';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { DEFAULT_SEARCH_MAX_AGE_DAYS } from './config';
import { ApiError } from './lib/errors';
import { analysesRoutes } from './routes/analyses';
import { healthRoutes } from './routes/health';
import { readingListRoutes } from './routes/readingList';
import { searchRoutes } from './routes/search';
import { sourcesRoutes } from './routes/sources';
import { createInMemoryRepositories } from './repositories/inMemory';
import type { Repositories } from './repositories/types';
import type { AnalysisService } from './services/analysisService';
import { MockAnalysisService } from './services/mock/mockAnalysisService';
import { MockSearchService } from './services/mock/mockSearchService';
import type { SearchService } from './services/searchService';
import { SearchSnapshotCache } from './services/searchSnapshotCache';

export interface AppDeps {
  searchService: SearchService;
  searchSnapshots: SearchSnapshotCache;
  analysisService: AnalysisService;
  /** Persistence (articles, analyses, To Read list). Defaults to in-memory. */
  repositories: Repositories;
  /** Search recency window in days (`SEARCH_MAX_AGE_DAYS`), applied to every source. */
  searchMaxAgeDays: number;
}

export interface BuildAppOptions extends Partial<AppDeps> {
  logger?: FastifyServerOptions['logger'];
  /** Latency of the default mock analysis service (ignored when `analysisService` is given). */
  mockLatencyMs?: number;
}

const errorBody = (code: string, message: string): ErrorResponse => ({ error: { code, message } });

/** Fill in any dependency not provided with its mock / in-memory implementation. */
export function createDefaultDeps(options: BuildAppOptions = {}): AppDeps {
  const repositories = options.repositories ?? createInMemoryRepositories();
  return {
    repositories,
    searchService: options.searchService ?? new MockSearchService(),
    searchSnapshots: options.searchSnapshots ?? new SearchSnapshotCache(),
    searchMaxAgeDays: options.searchMaxAgeDays ?? DEFAULT_SEARCH_MAX_AGE_DAYS,
    analysisService:
      options.analysisService ??
      new MockAnalysisService(repositories, { latencyMs: options.mockLatencyMs }),
  };
}

export async function buildApp(options: BuildAppOptions = {}) {
  const deps = createDefaultDeps(options);
  const app = Fastify({ logger: options.logger ?? false });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send(errorBody('VALIDATION_ERROR', err.message));
    }
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send(errorBody(err.code, err.message));
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      const code = (err as { code?: string }).code ?? 'BAD_REQUEST';
      return reply.code(status).send(errorBody(code, (err as Error).message));
    }
    req.log.error({ err }, 'Unhandled error');
    return reply.code(500).send(errorBody('INTERNAL_ERROR', 'Internal server error'));
  });

  app.setNotFoundHandler((req, reply) =>
    reply.code(404).send(errorBody('NOT_FOUND', `Route ${req.method} ${req.url} not found`)),
  );

  await app.register(
    async (api) => {
      await api.register(healthRoutes, deps);
      await api.register(sourcesRoutes, deps);
      await api.register(searchRoutes, deps);
      await api.register(analysesRoutes, deps);
      await api.register(readingListRoutes, deps);
    },
    { prefix: '/api' },
  );

  return app;
}
