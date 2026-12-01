import type { Config } from '../config';
import { notImplemented } from '../lib/errors';
import { MockLlmClient } from './mockLlmClient';
import type { LlmClient } from './types';

export type { LlmClient, LlmInput } from './types';

export interface LlmDeps {
  config: Pick<Config, 'LLM_PROVIDER' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>;
  /** Simulated latency of the mock client (tests pass 0). */
  mockLatencyMs?: number;
}

/** `LLM_PROVIDER=mock` (default) or `openai`. */
export function createLlmClient({ config, mockLatencyMs }: LlmDeps): LlmClient {
  switch (config.LLM_PROVIDER) {
    case 'openai':
      // Track C: OpenAI structured outputs + zod validation + one retry (llm/openai*.ts).
      return {
        provider: 'openai',
        model: config.OPENAI_MODEL ?? 'unset',
        analyze: async () => {
          throw notImplemented('LLM client "openai"');
        },
      };
    case 'mock':
      return new MockLlmClient(mockLatencyMs);
  }
}
