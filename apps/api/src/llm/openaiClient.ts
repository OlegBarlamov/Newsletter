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
/** How much of an invalid model output to put in the log. */
const LOG_EXCERPT_CHARS = 500;

/** Where failures are logged (Fastify's logger fits). */
export interface LlmLog {
  warn(details: object, message: string): void;
}

/** Summary + sentiment from OpenAI in one request (Responses API, strict JSON schema). */
export class OpenAiLlmClient implements LlmClient {
  readonly provider = 'openai';
  readonly model: string;
  private readonly client: OpenAiResponsesApi;
  private readonly log: LlmLog;

  private readonly temperature?: number;

  constructor(options: {
    apiKey: string;
    model: string;
    /** Sent only when set: reasoning models reject a custom temperature. */
    temperature?: number;
    client?: OpenAiResponsesApi;
    log?: LlmLog;
  }) {
    this.model = options.model;
    this.temperature = options.temperature;
    this.client =
      options.client ?? new OpenAI({ apiKey: options.apiKey, timeout: 30_000, maxRetries: 1 });
    this.log = options.log ?? { warn: () => {} };
  }

  async analyze({ title, text }: LlmInput, signal?: AbortSignal): Promise<AnalysisOutput> {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      const output = await this.request(title, text, attempt, signal);
      if (output) return output;
    }
    throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
  }

  /**
   * One request. Returns null when the output is invalid (a refusal, bad JSON or a failed check);
   * every invalid output and every API error is logged with the reason.
   */
  private async request(title: string, text: string, attempt: number, signal?: AbortSignal) {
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
          ...(this.temperature === undefined ? {} : { temperature: this.temperature }),
        },
        { signal },
      );
    } catch (err) {
      this.logApiError(err, attempt);
      throw toApiError(err);
    }

    const invalid = (reason: string) => {
      this.log.warn(
        {
          model: this.model,
          attempt,
          reason,
          output: response.output_text.slice(0, LOG_EXCERPT_CHARS),
        },
        'LLM returned an invalid analysis',
      );
      return null;
    };

    const refused = response.output.some((item) => item.content?.some((c) => c.type === 'refusal'));
    if (refused) return invalid('refusal');
    let json: unknown;
    try {
      json = JSON.parse(response.output_text);
    } catch {
      return invalid('output is not valid JSON');
    }
    try {
      return parseAnalysisOutput(json);
    } catch (err) {
      // `parseAnalysisOutput` names the failing field, e.g. "keyPoints must be a list of 3–5 items".
      return invalid(err instanceof Error ? err.message : 'failed the output check');
    }
  }

  /**
   * Status, code and the request field at fault (`param`). The provider's message is logged only
   * for request-format errors (400/404/422), where it explains what to fix; for auth errors
   * (401/403) it can contain part of the API key, so it is left out.
   */
  private logApiError(err: unknown, attempt: number) {
    if (!(err instanceof OpenAI.APIError)) return;
    const status = err.status;
    const explainsRequest = status === 400 || status === 404 || status === 422;
    this.log.warn(
      {
        model: this.model,
        attempt,
        status,
        code: err.code,
        type: err.type,
        param: err.param,
        ...(explainsRequest ? { providerMessage: err.message } : {}),
      },
      'LLM request failed',
    );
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
