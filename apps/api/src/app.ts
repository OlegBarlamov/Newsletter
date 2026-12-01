import type { ErrorResponse } from '@news-insight/shared';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { compose, type ComposeOptions } from './compose';
import { type Config, loadConfig } from './config';
import type { ContentExtractor } from './extraction/types';
import type { IngestService } from './ingest/types';
import { ApiError } from './lib/errors';
import type { LlmClient } from './llm/types';
import type { Repositories } from './repositories/types';
import { analysesRoutes } from './routes/analyses';
import { feedRoutes } from './routes/feed';
import { healthRoutes } from './routes/health';
import { searchRoutes } from './routes/search';
import { sourcesRoutes } from './routes/sources';
import type { SearchService } from './search/types';
import type { AnalysisService } from './services/analysisService';

/** Everything the routes need; built by `compose.ts`. */
export interface AppDeps {
  config: Config;
  /** Persistence (articles, analyses, source status). */
  repositories: Repositories;
  llm: LlmClient;
  extractor: ContentExtractor;
  analysisService: AnalysisService;
  searchService: SearchService;
  ingestService: IngestService;
  /** Release resources (database connections); called when the app closes. */
  dispose: () => Promise<void>;
}

export interface BuildAppOptions extends ComposeOptions {
  /** Defaults to `loadConfig({})`: full mock mode, independent of `process.env`. */
  config?: Config;
  logger?: FastifyServerOptions['logger'];
}

const errorBody = (code: string, message: string): ErrorResponse => ({ error: { code, message } });

/**
 * The Fastify app with every route under `/api`. Dependencies not given in `options` are built
 * by `compose(config)`, so `buildApp()` is the app in full mock mode.
 */
export async function buildApp(options: BuildAppOptions = {}) {
  const { config = loadConfig({}), logger, ...overrides } = options;
  const deps = await compose(config, overrides);
  const app = Fastify({ logger: logger ?? false });
  app.addHook('onClose', async () => deps.dispose());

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
      await api.register(feedRoutes, deps);
      await api.register(analysesRoutes, deps);
    },
    { prefix: '/api' },
  );

  return app;
}
