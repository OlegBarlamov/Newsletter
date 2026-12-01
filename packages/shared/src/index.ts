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
  /** Full article body when the source provides it directly (e.g. Guardian API). */
  fullText: z.string().max(500_000).nullable().optional(),
});
export type ArticleRef = z.infer<typeof ArticleRefSchema>;

/** What is stored and returned alongside an analysis (no full text). */
export const ArticleSnapshotSchema = ArticleRefSchema.omit({ fullText: true });
export type ArticleSnapshot = z.infer<typeof ArticleSnapshotSchema>;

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
// Pagination ("Load more"): stateless keyset cursors (SPEC §2)
// ---------------------------------------------------------------------------

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 50;

/** `cursor` is opaque to clients: pass back the `nextCursor` of the previous page. */
export const PaginationQuerySchema = z.object({
  cursor: z.preprocess(emptyToUndefined, z.string().max(1000).optional()),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  ),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

/** `null` when there are no more pages. */
const NextCursorSchema = z.string().nullable();

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/**
 * The recency window is fixed server-side (`SEARCH_MAX_AGE_DAYS`), not a request param.
 * Unknown params (e.g. a legacy `days=7` from an old saved link) are stripped, not rejected.
 */
export const SearchQuerySchema = PaginationQuerySchema.extend({
  /** Empty means the latest feed ("Top stories"). */
  q: z.string().trim().max(200).default(''),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** `analysisId` is looked up by normalized URL for each page, so it reflects the current state. */
export const SearchResultSchema = ArticleRefSchema.extend({
  /** Present when this article has already been analyzed. */
  analysisId: z.string().optional(),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

export const SearchWarningSchema = z.object({
  sourceId: z.string().optional(),
  message: z.string(),
});
export type SearchWarning = z.infer<typeof SearchWarningSchema>;

/**
 * One page of search results (SPEC §5). Paging is stateless: `nextCursor` encodes the keyset
 * position (`sortAt`, `id`) of the last item, so a cursor never expires and stays valid across
 * server instances. An unreadable cursor is a 400 `INVALID_CURSOR`.
 */
export const SearchResponseSchema = z.object({
  results: z.array(SearchResultSchema),
  /** Source problems (failures, quota). Only returned with the first page; later pages send `[]`. */
  warnings: z.array(SearchWarningSchema),
  nextCursor: NextCursorSchema,
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export const HistoryQuerySchema = PaginationQuerySchema.extend({
  q: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  sentiment: z.preprocess(emptyToUndefined, SentimentLabelSchema.optional()),
  sourceId: z.preprocess(emptyToUndefined, z.string().max(100).optional()),
});
export type HistoryQuery = z.infer<typeof HistoryQuerySchema>;

export const HistoryResponseSchema = z.object({
  items: z.array(AnalysisSchema),
  nextCursor: NextCursorSchema,
});
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;

// ---------------------------------------------------------------------------
// Sources & health
// ---------------------------------------------------------------------------

/** Outcome of the last fetch of a source by ingestion (`skipped` = within the cooldown). */
export const SourceFetchStatusSchema = z.enum(['ok', 'error', 'skipped']);
export type SourceFetchStatus = z.infer<typeof SourceFetchStatusSchema>;

/** Ingestion state of a source (`source_status` row). Every field is null until it is fetched once. */
export const SourceStatusSchema = z.object({
  /** When the source was last fetched (ISO 8601); drives "Updated X ago" and the cooldown. */
  lastFetchedAt: z.iso.datetime({ offset: true }).nullable(),
  lastStatus: SourceFetchStatusSchema.nullable(),
  /** Number of items the last fetch returned. */
  lastItems: z.number().int().min(0).nullable(),
  /** User-safe error message of the last failed fetch. */
  lastError: z.string().nullable(),
});
export type SourceStatus = z.infer<typeof SourceStatusSchema>;

export const SourceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** False when the source is configured but disabled (e.g. its API key is missing). */
  enabled: z.boolean(),
  status: SourceStatusSchema,
});
export type SourceSummary = z.infer<typeof SourceSummarySchema>;

export const SourcesResponseSchema = z.object({
  sources: z.array(SourceSummarySchema),
});
export type SourcesResponse = z.infer<typeof SourcesResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  llm: z.object({ provider: z.string(), model: z.string() }),
  /** Ids of enabled sources. */
  sources: z.array(z.string()),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ---------------------------------------------------------------------------
// Feed refresh (POST /api/feed/refresh, GET /api/cron/refresh)
// ---------------------------------------------------------------------------

/** Per-source result of one refresh. `skipped` means the source is within its cooldown. */
export const RefreshSourceResultSchema = z.object({
  id: z.string(),
  status: SourceFetchStatusSchema,
  /** Items fetched from the source (0 when skipped or failed). */
  items: z.number().int().min(0),
  /** User-safe message, present when `status` is `error`. */
  error: z.string().optional(),
});
export type RefreshSourceResult = z.infer<typeof RefreshSourceResultSchema>;

export const RefreshResponseSchema = z.object({
  sources: z.array(RefreshSourceResultSchema),
});
export type RefreshResponse = z.infer<typeof RefreshResponseSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Error codes the API returns, with their HTTP status (SPEC §3, §5). `code` in the response is
 * typed as a plain string so clients tolerate codes added later (and framework codes).
 */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  INVALID_CURSOR: 400,
  UNAUTHORIZED: 401,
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
