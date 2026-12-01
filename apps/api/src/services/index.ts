import type { Config } from '../config';
import type { ContentExtractor } from '../extraction/types';
import type { LlmClient } from '../llm/types';
import type { Repositories } from '../repositories/types';
import type { AnalysisService } from './analysisService';
import { DefaultAnalysisService } from './defaultAnalysisService';

export type { AnalysisService } from './analysisService';

export interface AnalysisDeps {
  config: Config;
  repositories: Repositories;
  llm: LlmClient;
  extractor: ContentExtractor;
  mockLatencyMs?: number;
}

/**
 * The analyze flow over whichever `extractor` and `llm` the config selects (mock by default).
 * Simulated latency lives in the mock clients, not here.
 */
export function createAnalysisService({
  config,
  repositories,
  llm,
  extractor,
}: AnalysisDeps): AnalysisService {
  return new DefaultAnalysisService(repositories, extractor, llm, {
    maxInputChars: config.LLM_MAX_INPUT_CHARS,
  });
}
