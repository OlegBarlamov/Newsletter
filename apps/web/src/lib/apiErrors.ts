import { ERROR_STATUS, type ErrorCode } from '@news-insight/shared';
import { ApiRequestError } from '../api/client';
import { errorMessage } from './format';

export interface ErrorDescription {
  title: string;
  message: string;
  /** False when retrying cannot help (e.g. the article has no usable content). */
  retryable: boolean;
}

/**
 * Failures that get their own message. `message: null` means the server's message is shown
 * (it is written to be safe for users).
 */
const KNOWN_ERRORS: Partial<
  Record<ErrorCode, { title: string; message: string | null; retryable: boolean }>
> = {
  NO_CONTENT: {
    title: 'Nothing to analyze',
    message:
      'We could not get any text for this article (no readable page and no snippet). Try the original link instead.',
    retryable: false,
  },
  RATE_LIMITED: {
    title: 'Too many analyses',
    message: 'You have hit the analysis limit. Please wait a minute and try again.',
    retryable: true,
  },
  LLM_INVALID_OUTPUT: {
    title: 'The AI returned an unusable answer',
    message: 'The summary did not pass validation, even after a retry. Trying again usually helps.',
    retryable: true,
  },
  LLM_UNAVAILABLE: {
    title: 'The AI service is unavailable',
    message: 'The AI provider is over its quota or rate limit right now. Please try again later.',
    retryable: true,
  },
  LLM_TIMEOUT: {
    title: 'The analysis timed out',
    message: 'The AI took too long to respond. Please try again.',
    retryable: true,
  },
  SOURCE_UNAVAILABLE: { title: 'The news source is unavailable', message: null, retryable: true },
};

/** A clear, user-facing description of a failed `POST /api/analyses`. */
export function describeAnalyzeError(error: unknown): ErrorDescription {
  if (error instanceof ApiRequestError) {
    // Without an API code (e.g. a gateway 504), fall back to the HTTP status.
    const code =
      error.code === 'HTTP_ERROR'
        ? (Object.keys(KNOWN_ERRORS) as ErrorCode[]).find((c) => ERROR_STATUS[c] === error.status)
        : error.code;
    const known = code ? KNOWN_ERRORS[code as ErrorCode] : undefined;
    if (known) return { ...known, message: known.message ?? error.message };
  }
  return { title: 'Analysis failed', message: errorMessage(error), retryable: true };
}
