import type { Config } from '../config';
import type { ContentExtractor } from '../extraction/types';
import type { LlmClient } from '../llm/types';
import type { Repositories } from '../repositories/types';
import type { AnalysisService } from './analysisService';
import { MockAnalysisService } from './mock/mockAnalysisService';

export type { AnalysisService } from './analysisService';

export interface AnalysisDeps {
  config: Config;
  repositories: Repositories;
  llm: LlmClient;
  extractor: ContentExtractor;
  mockLatencyMs?: number;
}

/**
 * M-API: replace with `DefaultAnalysisService` (stored result -> `extractor` -> cap input at
 * `LLM_MAX_INPUT_CHARS` -> `llm` -> `saveAnalysis`) and delete `MockAnalysisService`.
 */
export function createAnalysisService({
  repositories,
  mockLatencyMs,
}: AnalysisDeps): AnalysisService {
  return new MockAnalysisService(repositories, { latencyMs: mockLatencyMs });
}
