import type { ErrorResponse } from '@news-insight/shared';
import Fastify, { type FastifyServerOptions } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { type Config, loadConfig } from './config';
import { MockExtractor } from './extraction/mockExtractor';
import type { ContentExtractor } from './extraction/types';
import { ApiError, notImplemented } from './lib/errors';
import { MockLlmClient } from './llm/mockLlmClient';
import type { LlmClient } from './llm/types';
import { createInMemoryRepositories, type Repositories } from './repositories';
import { analysesRoutes } from './routes/analyses';
import { healthRoutes } from './routes/health';
import { searchRoutes } from './routes/search';
import { sourcesRoutes } from './routes/sources';
import { createNewsSource } from './sources';
import type { NewsSource } from './sources/types';

/** Everything the routes need. */
export interface AppDeps {
  config: Config;
  repositories: Repositories;
  source: NewsSource;
  llm: LlmClient;
  extractor: ContentExtractor;
}

export interface BuildAppOptions extends Partial<AppDeps> {
  logger?: FastifyServerOptions['logger'];
}

/** Every dependency from config; tests may pass their own instead (`BuildAppOptions`). */
function createDeps(config: Config, overrides: Partial<AppDeps>): AppDeps {
  const llm: LlmClient =
    config.LLM_PROVIDER === 'openai'
      ? {
          // Track C: OpenAI structured outputs + zod validation + one retry.
          provider: 'openai',
          model: config.OPENAI_MODEL ?? 'unset',
          analyze: async () => {
            throw notImplemented('LLM_PROVIDER=openai');
          },
        }
      : new MockLlmClient(config.MOCK_LATENCY_MS);

  const extractor: ContentExtractor =
    config.EXTRACTOR === 'readability'
      ? {
          // Track D: safe fetch + Readability with snippet fallback.
          extract: async () => {
            throw notImplemented('EXTRACTOR=readability');
          },
        }
      : new MockExtractor(config.MIN_FULLTEXT_CHARS);

  return {
    config,
    repositories: overrides.repositories ?? createInMemoryRepositories(),
    source: overrides.source ?? createNewsSource(config),
    llm: overrides.llm ?? llm,
    extractor: overrides.extractor ?? extractor,
  };
}

const errorBody = (code: string, message: string): ErrorResponse => ({ error: { code, message } });

/** The Fastify app with every route under `/api`. `buildApp()` is the app in full mock mode. */
export async function buildApp(options: BuildAppOptions = {}) {
  const { config = loadConfig({}), logger = false, ...overrides } = options;
  const deps = createDeps(config, overrides);
  const app = Fastify({ logger });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((err, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send(errorBody('VALIDATION_ERROR', err.message));
    }
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send(errorBody(err.code, err.message));
    }
    // Fastify's own client errors (bad JSON, body too large, ...).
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
    },
    { prefix: '/api' },
  );

  return app;
}
