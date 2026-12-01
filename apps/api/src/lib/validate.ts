import {
  type AnalysisOutput,
  type AnalyzeRequest,
  type ArticleRef,
  HISTORY_MAX_LIMIT,
  HISTORY_PAGE_SIZE,
  type HistoryQuery,
  type SearchQuery,
  SENTIMENT_LABELS,
  type SentimentLabel,
} from '@news-insight/shared';
import { apiError } from './errors';

// Checks for data that comes from outside: request bodies and query strings, news source
// responses and LLM output. Each `parse*` function returns a typed value or throws a 400
// `VALIDATION_ERROR` whose message names the bad field.

const fail = (message: string): never => {
  throw apiError('VALIDATION_ERROR', message);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A trimmed string of `min`–`max` characters. */
function text(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') return fail(`${field} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    return fail(`${field} must be ${min}–${max} characters`);
  }
  return trimmed;
}

/** A query-string value: missing or empty (`?q=`) means undefined. */
function queryParam(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === '') return undefined;
  return text(value, field, 0, max) || undefined;
}

/** A whole number from a query string, within `min`–`max`; missing or empty means `fallback`. */
function queryInt(value: unknown, field: string, min: number, max: number, fallback: number) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    return fail(`${field} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

function sentimentLabel(value: unknown, field: string): SentimentLabel {
  if (!SENTIMENT_LABELS.includes(value as SentimentLabel)) {
    return fail(`${field} must be one of: ${SENTIMENT_LABELS.join(', ')}`);
  }
  return value as SentimentLabel;
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** Each article a news source returns, and the article fields of `POST /api/analyses`. */
export function parseArticleRef(value: unknown): ArticleRef {
  if (!isObject(value)) return fail('article must be an object');
  const url = text(value.url, 'url', 1, 2000);
  if (!isHttpUrl(url)) fail('url must be an http(s) URL');

  const { publishedAt, snippet } = value;
  if (publishedAt !== null && (typeof publishedAt !== 'string' || isNaN(Date.parse(publishedAt)))) {
    fail('publishedAt must be an ISO 8601 date or null');
  }
  if (snippet !== null && typeof snippet !== 'string') fail('snippet must be a string or null');

  return {
    url,
    title: text(value.title, 'title', 1, 1000),
    sourceId: text(value.sourceId, 'sourceId', 1, 100),
    outlet: text(value.outlet, 'outlet', 0, 200),
    publishedAt: publishedAt as string | null,
    snippet: snippet === null ? null : (snippet as string).slice(0, 10_000),
  };
}

/** `POST /api/analyses`: the article fields as search returned them, plus the signature. */
export function parseAnalyzeRequest(value: unknown): AnalyzeRequest {
  const article = parseArticleRef(value);
  const signature = text((value as Record<string, unknown>).signature, 'signature', 1, 200);
  return { ...article, signature };
}

/** `GET /api/search?q=&before=` */
export function parseSearchQuery(query: unknown): SearchQuery {
  const params = isObject(query) ? query : {};
  const before = queryParam(params.before, 'before', 40);
  if (before !== undefined && isNaN(Date.parse(before))) {
    fail('before must be an ISO 8601 date');
  }
  return {
    q: queryParam(params.q, 'q', 200) ?? '',
    // Normalized, so it compares correctly with the ISO `publishedAt` strings.
    before: before && new Date(before).toISOString(),
  };
}

/** `GET /api/analyses?q=&sentiment=&offset=&limit=` */
export function parseHistoryQuery(query: unknown): HistoryQuery {
  const params = isObject(query) ? query : {};
  const sentiment = queryParam(params.sentiment, 'sentiment', 20);
  return {
    q: queryParam(params.q, 'q', 200),
    sentiment: sentiment === undefined ? undefined : sentimentLabel(sentiment, 'sentiment'),
    offset: queryInt(params.offset, 'offset', 0, Number.MAX_SAFE_INTEGER, 0),
    limit: queryInt(params.limit, 'limit', 1, HISTORY_MAX_LIMIT, HISTORY_PAGE_SIZE),
  };
}

/** The scores that fit each sentiment label, so a "positive" never comes with a negative score. */
const SCORE_RANGE: Record<SentimentLabel, [number, number]> = {
  positive: [0.1, 1],
  negative: [-1, -0.1],
  neutral: [-0.3, 0.3],
  mixed: [-1, 1],
};

/** What an LLM returned; anything else must not be stored. */
export function parseAnalysisOutput(value: unknown): AnalysisOutput {
  if (!isObject(value)) return fail('analysis must be an object');
  const { keyPoints, sentiment } = value;
  if (!Array.isArray(keyPoints) || keyPoints.length < 3 || keyPoints.length > 5) {
    fail('keyPoints must be a list of 3–5 items');
  }
  if (!isObject(sentiment)) return fail('sentiment must be an object');
  const { score } = sentiment;
  if (typeof score !== 'number' || score < -1 || score > 1) {
    fail('sentiment.score must be a number from -1 to 1');
  }
  const label = sentimentLabel(sentiment.label, 'sentiment.label');
  const [min, max] = SCORE_RANGE[label];
  if ((score as number) < min || (score as number) > max) {
    fail(`sentiment.score must be from ${min} to ${max} for a ${label} label`);
  }
  return {
    tldr: text(value.tldr, 'tldr', 1, 5000),
    keyPoints: (keyPoints as unknown[]).map((p, i) => text(p, `keyPoints[${i}]`, 1, 2000)),
    sentiment: {
      label,
      score: score as number,
      rationale: text(sentiment.rationale, 'sentiment.rationale', 1, 2000),
    },
  };
}
