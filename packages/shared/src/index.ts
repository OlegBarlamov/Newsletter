// The API contract shared by apps/api and apps/web: plain TypeScript types and a few constants.
// The API checks incoming data in `apps/api/src/lib/validate.ts`.

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

/** An article as a news source returns it, and as the web sends it to be analyzed. */
export interface ArticleRef {
  /** http(s) URL of the article. */
  url: string;
  title: string;
  /** Id of the news source it came from (e.g. `gnews`, `mock`). */
  sourceId: string;
  /** Publisher name shown in the UI (e.g. "BBC News"). */
  outlet: string;
  /** ISO 8601 timestamp, or null when the source does not provide one. */
  publishedAt: string | null;
  snippet: string | null;
}

export const CONTENT_STATUSES = ['full', 'partial', 'paywalled', 'failed'] as const;
/** How much of the article text the analysis was based on. */
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

export const SENTIMENT_LABELS = ['positive', 'neutral', 'negative', 'mixed'] as const;
export type SentimentLabel = (typeof SENTIMENT_LABELS)[number];

export interface Sentiment {
  label: SentimentLabel;
  /** From -1 (very negative) to 1 (very positive). */
  score: number;
  /** One or two sentences explaining the label. */
  rationale: string;
}

/** What the LLM must return for one article: a TL;DR, 3–5 key points and the sentiment. */
export interface AnalysisOutput {
  tldr: string;
  keyPoints: string[];
  sentiment: Sentiment;
}

/** A stored analysis: the LLM output plus the article and some metadata. */
export interface Analysis extends AnalysisOutput {
  id: string;
  article: ArticleRef;
  contentStatus: ContentStatus;
  /** True when the article text was cut to `LLM_MAX_INPUT_CHARS` before the LLM saw it. */
  inputTruncated: boolean;
  llmProvider: string;
  llmModel: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/** `POST /api/analyses` body is an `ArticleRef`. */
export interface AnalyzeResponse {
  analysis: Analysis;
  /** True when a stored analysis for the same URL was returned. */
  cached: boolean;
}

// ---------------------------------------------------------------------------
// Search: `GET /api/search?q=&before=` (live from the configured news source)
// ---------------------------------------------------------------------------

export const SEARCH_LIMIT = 10;

export interface SearchQuery {
  /** Empty means the latest headlines ("Top stories"). */
  q: string;
  /** Only articles published strictly before this ISO 8601 time: the previous page's `nextBefore`. */
  before?: string;
}

export interface SearchResult extends ArticleRef {
  /** Present when this article has already been analyzed. */
  analysisId?: string;
}

/** A source failure is an error response (`SOURCE_UNAVAILABLE`), not part of this body. */
export interface SearchResponse {
  /** Up to `SEARCH_LIMIT` articles. */
  results: SearchResult[];
  /**
   * "Load more": pass this back as `before` to get older articles. It is the oldest `publishedAt`
   * on this page, or `null` when the page was not full (no more articles).
   */
  nextBefore: string | null;
}

// ---------------------------------------------------------------------------
// History: `GET /api/analyses?q=&sentiment=&offset=&limit=`
// ---------------------------------------------------------------------------

export const HISTORY_PAGE_SIZE = 20;
export const HISTORY_MAX_LIMIT = 50;

export interface HistoryQuery {
  /** Matches the article title or the TL;DR, case-insensitively. */
  q?: string;
  sentiment?: SentimentLabel;
  offset: number;
  limit: number;
}

export interface HistoryResponse {
  items: Analysis[];
  /** Offset of the next page, or `null` when there are no more items. */
  nextOffset: number | null;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

/** `GET /api/health`. */
export interface HealthResponse {
  status: 'ok';
  llm: { provider: string; model: string };
  /** Ids of the configured sources. */
  sources: string[];
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Error codes the API returns, with their HTTP status. Clients should tolerate other codes too
 * (e.g. Fastify's own `FST_ERR_*` codes for malformed requests).
 */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  NOT_FOUND: 404,
  /** No usable article content (no text and no snippet). */
  NO_CONTENT: 422,
  /** Per-IP rate limit on `POST /api/analyses`. */
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  NOT_IMPLEMENTED: 501,
  /** The LLM output is still invalid after one retry. */
  LLM_INVALID_OUTPUT: 502,
  /** LLM quota exhausted or rate-limited upstream. */
  LLM_UNAVAILABLE: 503,
  LLM_TIMEOUT: 504,
  /** The news source failed or is out of quota; the message is safe to show. */
  SOURCE_UNAVAILABLE: 503,
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;

/** Every error response has this shape. */
export interface ErrorResponse {
  error: { code: string; message: string };
}
