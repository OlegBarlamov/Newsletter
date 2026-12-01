import { z } from 'zod';

/** Treat empty query-string values (`?sentiment=`) as "not set". */
const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

export const ArticleRefSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  title: z.string().trim().min(1).max(1000),
  sourceId: z.string().min(1).max(100),
  outlet: z.string().max(200),
  /** ISO 8601 timestamp, or null when the source does not provide one. */
  publishedAt: z.iso.datetime({ offset: true }).nullable(),
  snippet: z.string().max(10_000).nullable(),
});
export type ArticleRef = z.infer<typeof ArticleRefSchema>;

/** What is stored and returned alongside an analysis. */
export const ArticleSnapshotSchema = ArticleRefSchema;
export type ArticleSnapshot = ArticleRef;

export const ContentStatusSchema = z.enum(['full', 'partial', 'paywalled', 'failed']);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

export const SentimentLabelSchema = z.enum(['positive', 'neutral', 'negative', 'mixed']);
export type SentimentLabel = z.infer<typeof SentimentLabelSchema>;

export const SentimentSchema = z.object({
  label: SentimentLabelSchema,
  score: z.number().min(-1).max(1),
  rationale: z.string().trim().min(1),
});
export type Sentiment = z.infer<typeof SentimentSchema>;

/** The structured output the LLM must produce (SPEC §3). */
export const AnalysisOutputSchema = z.object({
  tldr: z.string().trim().min(1),
  keyPoints: z.array(z.string().trim().min(1)).min(3).max(5),
  sentiment: SentimentSchema,
});
export type AnalysisOutput = z.infer<typeof AnalysisOutputSchema>;

/** A stored analysis: LLM output + article snapshot + metadata. */
export const AnalysisSchema = AnalysisOutputSchema.extend({
  id: z.string().min(1),
  article: ArticleSnapshotSchema,
  contentStatus: ContentStatusSchema,
  inputTruncated: z.boolean(),
  llmProvider: z.string(),
  llmModel: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

export const AnalyzeRequestSchema = ArticleRefSchema;
export type AnalyzeRequest = ArticleRef;

export const AnalyzeResponseSchema = z.object({
  analysis: AnalysisSchema,
  cached: z.boolean(),
});
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

export const AnalysisIdParamsSchema = z.object({ id: z.string().min(1).max(100) });
export type AnalysisIdParams = z.infer<typeof AnalysisIdParamsSchema>;

// ---------------------------------------------------------------------------
// Search (live from the configured news source; no paging)
// ---------------------------------------------------------------------------

export const SEARCH_LIMIT = 10;

export const SearchQuerySchema = z.object({
  /** Empty means the latest headlines ("Top stories"). */
  q: z.string().trim().max(200).default(''),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** `analysisId` is looked up by normalized URL, so it reflects the current state. */
export const SearchResultSchema = ArticleRefSchema.extend({
  /** Present when this article has already been analyzed. */
  analysisId: z.string().optional(),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

/** A source failure is an error response (`SOURCE_UNAVAILABLE`), not part of this body. */
export const SearchResponseSchema = z.object({
  results: z.array(SearchResultSchema),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

// ---------------------------------------------------------------------------
// History ("Load more" with a plain offset)
// ---------------------------------------------------------------------------

export const HISTORY_PAGE_SIZE = 20;

export const HistoryQuerySchema = z.object({
  q: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  sentiment: z.preprocess(emptyToUndefined, SentimentLabelSchema.optional()),
  sourceId: z.preprocess(emptyToUndefined, z.string().max(100).optional()),
  offset: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).default(0)),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(50).default(HISTORY_PAGE_SIZE),
  ),
});
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;

export const HistoryResponseSchema = z.object({
  items: z.array(AnalysisSchema),
  /** Offset of the next page, or `null` when there are no more items. */
  nextOffset: z.number().int().nullable(),
});
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;

// ---------------------------------------------------------------------------
// Sources & health
// ---------------------------------------------------------------------------

export const SourceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
});
export type SourceSummary = z.infer<typeof SourceSummarySchema>;

/** The configured news source(s); used by the History source filter. */
export const SourcesResponseSchema = z.object({
  sources: z.array(SourceSummarySchema),
});
export type SourcesResponse = z.infer<typeof SourcesResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  llm: z.object({ provider: z.string(), model: z.string() }),
  /** Ids of the configured sources. */
  sources: z.array(z.string()),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Error codes the API returns, with their HTTP status (SPEC §3, §5). `code` in the response is
 * typed as a plain string so clients tolerate codes added later (and framework codes).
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

export const ErrorCodeSchema = z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]);

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
