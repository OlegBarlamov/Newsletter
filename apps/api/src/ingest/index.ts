import type { Config } from '../config';
import type { Repositories } from '../repositories/types';
import type { Sources } from '../sources';
import { StubIngestService } from './stubIngestService';
import type { IngestService } from './types';

export type { IngestService } from './types';

export interface IngestDeps {
  config: Config;
  repositories: Repositories;
  sources: Sources;
  mockLatencyMs?: number;
}

/**
 * M-API: `MockIngestService` when `MOCK_SOURCES=true`. G: the real ingestion over
 * `sources.registry` (fixture sources in mock mode), replacing the mock.
 */
export function createIngestService({ repositories, sources }: IngestDeps): IngestService {
  return new StubIngestService(sources.registry.summaries, repositories.sourceStatus);
}
