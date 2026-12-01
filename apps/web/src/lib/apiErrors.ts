import { ERROR_STATUS, type ErrorCode } from '@news-insight/shared';
import { ApiRequestError } from '../api/client';
import { errorMessage } from './format';

export interface ErrorDescription {
  title: string;
  message: string;
  /** False when retrying cannot help (e.g. the article has no usable content). */
  retryable: boolean;
}

/** The analyze failures from SPEC §3 that get their own message (422, 429, 502, 503, 504). */
type AnalyzeErrorCode = Extract<
  ErrorCode,
  'NO_CONTENT' | 'RATE_LIMITED' | 'LLM_INVALID_OUTPUT' | 'LLM_UNAVAILABLE' | 'LLM_TIMEOUT'
>;

const ANALYZE_ERRORS: Record<AnalyzeErrorCode, ErrorDescription> = {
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
};

const isAnalyzeCode = (code: string): code is AnalyzeErrorCode => code in ANALYZE_ERRORS;

/** Falls back to the HTTP status when the body has no API code (e.g. a gateway 504). */
function analyzeCodeFor(error: ApiRequestError): AnalyzeErrorCode | undefined {
  if (isAnalyzeCode(error.code)) return error.code;
  if (error.code !== 'HTTP_ERROR') return undefined;
  return (Object.keys(ANALYZE_ERRORS) as AnalyzeErrorCode[]).find(
    (code) => ERROR_STATUS[code] === error.status,
  );
}

const formatWait = (seconds: number) =>
  seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;

/** A clear, user-facing description of a failed `POST /api/analyses`. */
export function describeAnalyzeError(error: unknown): ErrorDescription {
  if (error instanceof ApiRequestError) {
    const code = analyzeCodeFor(error);
    if (code) {
      const description = ANALYZE_ERRORS[code];
      const wait = error.retryAfterSeconds;
      if (wait !== undefined && wait > 0 && (code === 'RATE_LIMITED' || code === 'LLM_UNAVAILABLE'))
        return {
          ...description,
          message: `${description.message} (Retry in ${formatWait(wait)}.)`,
        };
      return description;
    }
  }
  return { title: 'Analysis failed', message: errorMessage(error), retryable: true };
}
