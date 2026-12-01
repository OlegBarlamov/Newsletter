import type { AnalysisOutput, ContentStatus } from '@news-insight/shared';

export interface LlmInput {
  url: string;
  title: string;
  /** Article text, already capped at `LLM_MAX_INPUT_CHARS` by the caller. Untrusted data. */
  text: string;
  /** `partial` / `paywalled` tell the model not to infer beyond the given text. */
  contentStatus: ContentStatus;
}

/**
 * Summary + sentiment for one article. Implementations return output that passes
 * `parseAnalysisOutput` (`lib/validate.ts`), or throw an `ApiError`:
 * - 502 `LLM_INVALID_OUTPUT`: still invalid after one retry
 * - 503 `LLM_UNAVAILABLE`: quota exhausted or rate-limited upstream
 * - 504 `LLM_TIMEOUT`: timed out (or `signal` aborted)
 */
export interface LlmClient {
  /** Stored with each analysis and reported by `/api/health` (e.g. `mock`, `openai`). */
  readonly provider: string;
  readonly model: string;
  analyze(input: LlmInput, signal?: AbortSignal): Promise<AnalysisOutput>;
}
