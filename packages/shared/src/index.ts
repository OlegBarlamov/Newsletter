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
/**
 * How much of the article text could be read: `full`, `partial` (only a short text), `paywalled`
 * or `failed` (the page could not be read). Only `full` articles are sent to the LLM.
 */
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

/** The LLM output plus how it was produced. */
export interface AnalysisResult extends AnalysisOutput {
  /** True when a long article was cut to `LLM_MAX_INPUT_CHARS` before the LLM saw it. */
  inputTruncated: boolean;
  llmProvider: string;
  llmModel: string;
}

/** A stored analysis of one article. */
export interface Analysis {
  id: string;
  article: ArticleRef;
  contentStatus: ContentStatus;
  /**
   * The summary and sentiment, or `null` when the full article text was not available
   * (`contentStatus` is not `full`): then the LLM is not called at all.
   */
  result: AnalysisResult | null;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

/**
/**
 * `POST /api/analyses` body: an article from `GET /api/search`, with the signature it came with.
 * The server rejects it (`INVALID_SIGNATURE`) unless the fields are exactly the ones it returned.
 */
export interface AnalyzeRequest {
  url: string;
  title: string;
  sourceId: string;
  outlet: string;
  publishedAt: string | null;
  snippet: string | null;
  /** `SearchResult.signature`. */
  signature: string;
}

/**
 * A stored analysis with a result is returned as is (`cached: true`); one without a result is
 * tried again, in case the page is readable now.
 */
export interface AnalyzeResponse {
  analysis: Analysis;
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
  /** Server signature of the article fields; send it back in `AnalyzeRequest`. */
  signature: string;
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
  /** Only analyses with a result have a sentiment. */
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
  /** An `AnalyzeRequest` whose signature does not match its fields (changed or not from search). */
  INVALID_SIGNATURE: 400,
  NOT_FOUND: 404,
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
