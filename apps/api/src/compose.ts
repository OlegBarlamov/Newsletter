import type { AppDeps } from './app';
import type { Config } from './config';
import { createDatabase, type Database } from './db';
import { createContentExtractor } from './extraction';
import { createIngestService } from './ingest';
import { createLlmClient } from './llm';
import { createSearchService } from './search';
import { createAnalysisService } from './services';
import { createSources, type Sources } from './sources';

export interface ComposeOptions extends Partial<Omit<AppDeps, 'config'>> {
  /** Simulated latency of the mock services (tests pass 0). */
  mockLatencyMs?: number;
  /** Unexpected (non-`SourceError`) source failures, for logging. */
  onSourceError?: (sourceId: string, err: unknown) => void;
}

export interface Composition extends AppDeps {
  /** Non-fatal startup problems to log (e.g. a source disabled for a missing key). */
  warnings: string[];
}

/**
 * Build every dependency of the app from config, each through its folder's factory
 * (`db/`, `llm/`, `extraction/`, `services/`, `search/`, `ingest/`). Anything given in
 * `options` is used as is instead (tests). Used by `server.ts`, `buildApp` and the Vercel entry:
 *
 *   const app = await buildApp({ ...(await compose(loadConfig())), logger });
 */
export async function compose(config: Config, options: ComposeOptions = {}): Promise<Composition> {
  const { mockLatencyMs, onSourceError } = options;

  let database: Database | undefined;
  const repositories =
    options.repositories ?? (database = await createDatabase(config)).repositories;

  // Only read the sources config when a service that needs it is built here.
  let sources: Sources | undefined;
  const getSources = () => (sources ??= createSources(config));

  const llm = options.llm ?? createLlmClient({ config, mockLatencyMs });
  const extractor = options.extractor ?? createContentExtractor({ config });
  const analysisService =
    options.analysisService ??
    createAnalysisService({ config, repositories, llm, extractor, mockLatencyMs });
  const searchService =
    options.searchService ??
    createSearchService({
      config,
      repositories,
      sources: getSources(),
      onSourceError,
      mockLatencyMs,
    });
  const ingestService =
    options.ingestService ??
    createIngestService({ config, repositories, sources: getSources(), mockLatencyMs });

  return {
    config,
    repositories,
    llm,
    extractor,
    analysisService,
    searchService,
    ingestService,
    dispose: options.dispose ?? (async () => database?.close()),
    warnings: sources?.warnings ?? [],
  };
}
