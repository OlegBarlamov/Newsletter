import type { ErrorResponse } from '@news-insight/shared';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { type Config, loadConfig } from './config';
import { createDatabase } from './db';
import { MockExtractor } from './extraction/mockExtractor';
import { ReadabilityExtractor } from './extraction/readabilityExtractor';
import type { ContentExtractor } from './extraction/types';
import { ApiError } from './lib/errors';
import { MockLlmClient } from './llm/mockLlmClient';
import { type LlmLog, OpenAiLlmClient } from './llm/openaiClient';
import type { LlmClient } from './llm/types';
import { createRepositories, type Repositories } from './repositories';
import { analysesRoutes } from './routes/analyses';
import { healthRoutes } from './routes/health';
import { searchRoutes } from './routes/search';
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
async function createDeps(config: Config, overrides: Partial<AppDeps>, log: LlmLog) {
  const llm: LlmClient =
    config.LLM_PROVIDER === 'openai'
      ? // loadConfig requires both values for `openai`.
        new OpenAiLlmClient({
          apiKey: config.OPENAI_API_KEY!,
          model: config.OPENAI_MODEL!,
          temperature: config.OPENAI_TEMPERATURE,
          log,
        })
      : new MockLlmClient(config.MOCK_LATENCY_MS);

  const extractor: ContentExtractor =
    config.EXTRACTOR === 'readability'
      ? new ReadabilityExtractor({ minFullTextChars: config.MIN_FULLTEXT_CHARS })
      : new MockExtractor(config.MIN_FULLTEXT_CHARS);

  // Open the database unless the repositories are passed in; it is closed with the app.
  let repositories = overrides.repositories;
  let closeDatabase = async () => {};
  if (!repositories) {
    const database = await createDatabase(config.DATABASE_URL);
    repositories = createRepositories(database.db);
    closeDatabase = database.close;
  }

  const deps: AppDeps = {
    config,
    repositories,
    source: overrides.source ?? createNewsSource(config),
    llm: overrides.llm ?? llm,
    extractor: overrides.extractor ?? extractor,
  };
  return { deps, closeDatabase };
}

const errorBody = (code: string, message: string): ErrorResponse => ({ error: { code, message } });

/** The Fastify app with every route under `/api`. `buildApp()` is the app in full mock mode. */
export async function buildApp(options: BuildAppOptions = {}) {
  const { config = loadConfig({}), logger = false, ...overrides } = options;
  const app = Fastify({ logger });
  const { deps, closeDatabase } = await createDeps(config, overrides, app.log);
  app.addHook('onClose', closeDatabase);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      // Server-side failures (LLM, news source) are worth a trace; their messages are user-safe.
      if (err.statusCode >= 500) req.log.warn({ code: err.code }, err.message);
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
      await api.register(searchRoutes, deps);
      await api.register(analysesRoutes, deps);
    },
    { prefix: '/api' },
  );

  return app;
}
