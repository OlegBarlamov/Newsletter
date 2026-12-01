import type { AnalysisOutput } from '@news-insight/shared';
import OpenAI from 'openai';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import { type ApiError, apiError } from '../lib/errors';
import { parseAnalysisOutput } from '../lib/validate';
import { ANALYSIS_SCHEMA, buildUserMessage, SYSTEM_PROMPT } from './prompt';
import type { LlmClient, LlmInput } from './types';

/** The part of the OpenAI SDK this client uses, so tests can pass a fake. */
export interface OpenAiResponsesApi {
  responses: {
    create(
      body: ResponseCreateParamsNonStreaming,
      options?: { signal?: AbortSignal },
    ): Promise<{
      output_text: string;
      output: Array<{ type: string; content?: Array<{ type: string }> }>;
    }>;
  };
}

const ATTEMPTS = 2; // the first try and one retry when the output is invalid

/** Summary + sentiment from OpenAI in one request (Responses API, strict JSON schema). */
export class OpenAiLlmClient implements LlmClient {
  readonly provider = 'openai';
  readonly model: string;
  private readonly client: OpenAiResponsesApi;

  constructor(options: { apiKey: string; model: string; client?: OpenAiResponsesApi }) {
    this.model = options.model;
    this.client =
      options.client ?? new OpenAI({ apiKey: options.apiKey, timeout: 30_000, maxRetries: 1 });
  }

  async analyze({ title, text }: LlmInput, signal?: AbortSignal): Promise<AnalysisOutput> {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const output = await this.request(title, text, signal);
      if (output) return output;
    }
    throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
  }

  /** One request. Returns null when the output is invalid: bad JSON, failed check or a refusal. */
  private async request(title: string, text: string, signal?: AbortSignal) {
    let response;
    try {
      response = await this.client.responses.create(
        {
          model: this.model,
          instructions: SYSTEM_PROMPT,
          input: [{ role: 'user', content: buildUserMessage(title, text) }],
          text: {
            format: {
              type: 'json_schema',
              name: 'analysis',
              strict: true,
              schema: ANALYSIS_SCHEMA,
            },
          },
          store: false,
        },
        { signal },
      );
    } catch (err) {
      throw toApiError(err);
    }

    const refused = response.output.some((item) => item.content?.some((c) => c.type === 'refusal'));
    if (refused) return null;
    try {
      return parseAnalysisOutput(JSON.parse(response.output_text));
    } catch {
      return null;
    }
  }
}

/** SDK errors to user-safe API errors. Anything else is a bug and is rethrown as is. */
function toApiError(err: unknown): ApiError {
  if (err instanceof OpenAI.APIConnectionTimeoutError || err instanceof OpenAI.APIUserAbortError) {
    return apiError('LLM_TIMEOUT', 'The AI provider took too long to respond.');
  }
  if (err instanceof OpenAI.RateLimitError) {
    // Also `insufficient_quota`, which OpenAI sends as a 429 too.
    return apiError('LLM_UNAVAILABLE', 'The AI provider is busy or out of quota. Try again later.');
  }
  if (err instanceof OpenAI.APIError) {
    return apiError('LLM_UNAVAILABLE', 'The AI provider is unavailable. Try again later.');
  }
  throw err;
}
