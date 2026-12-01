import type { Config } from '../config';
import { notImplemented } from '../lib/errors';
import type { LlmClient } from './types';

export type { LlmClient, LlmInput } from './types';

export interface LlmDeps {
  config: Pick<Config, 'LLM_PROVIDER' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>;
  /** Simulated latency of the mock client (tests pass 0). */
  mockLatencyMs?: number;
}

/** `LLM_PROVIDER=mock` (default) or `openai`. */
export function createLlmClient({ config }: LlmDeps): LlmClient {
  switch (config.LLM_PROVIDER) {
    case 'openai':
      // Track C: OpenAI structured outputs + zod validation + one retry (llm/openai*.ts).
      return stubClient('openai', config.OPENAI_MODEL ?? 'unset');
    case 'mock':
      // M-API: MockLlmClient with the lexicon logic from services/mock/mockAnalysisService.ts.
      return stubClient('mock', 'mock-lexicon-v1');
  }
}

function stubClient(provider: string, model: string): LlmClient {
  return {
    provider,
    model,
    analyze: async () => {
      throw notImplemented(`LLM client "${provider}"`);
    },
  };
}
