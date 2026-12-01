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

/** The structured output the LLM must produce (SPEC §5). */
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

/** Detail view of an analysis; also says whether the article is on the To Read list. */
export const AnalysisDetailSchema = AnalysisSchema.extend({
  readingListId: z.string().optional(),
});
export type AnalysisDetail = z.infer<typeof AnalysisDetailSchema>;

// ---------------------------------------------------------------------------
// Pagination ("Load more", SPEC §4 / §6)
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
 * Unknown params (e.g. a legacy `days=7` from an old bookmark) are stripped, not rejected.
 */
export const SearchQuerySchema = PaginationQuerySchema.extend({
  /** Empty means the latest feed ("Top stories"). */
  q: z.string().trim().max(200).default(''),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** Flags are looked up by normalized URL for each page. */
export const SearchResultSchema = ArticleRefSchema.extend({
  /** Present when this article has already been analyzed. */
  analysisId: z.string().optional(),
  /** Present when this article is on the To Read list. */
  readingListId: z.string().optional(),
});
export type SearchResult = z.infer<typeof SearchResultSchema>;

export const SearchWarningSchema = z.object({
  sourceId: z.string().optional(),
  message: z.string(),
});
export type SearchWarning = z.infer<typeof SearchWarningSchema>;

export const SearchResponseSchema = z.object({
  results: z.array(SearchResultSchema),
  /** Only returned with the first page. */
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
// To Read list
// ---------------------------------------------------------------------------

export const ReadingListItemSchema = z.object({
  id: z.string().min(1),
  article: ArticleSnapshotSchema,
  addedAt: z.iso.datetime({ offset: true }),
  analysisId: z.string().optional(),
});
export type ReadingListItem = z.infer<typeof ReadingListItemSchema>;

export const ReadingListQuerySchema = PaginationQuerySchema;
export type ReadingListQuery = PaginationQuery;

export const ReadingListResponseSchema = z.object({
  items: z.array(ReadingListItemSchema),
  nextCursor: NextCursorSchema,
  /** Total number of saved articles (for the nav badge). */
  total: z.number().int().min(0),
});
export type ReadingListResponse = z.infer<typeof ReadingListResponseSchema>;

/** `PUT /api/reading-list` takes an ArticleRef; `fullText` is ignored. */
export const AddToReadingListRequestSchema = ArticleRefSchema;

export const AddToReadingListResponseSchema = z.object({
  item: ReadingListItemSchema,
  /** `false` when the normalized URL was already saved (idempotent). */
  created: z.boolean(),
});
export type AddToReadingListResponse = z.infer<typeof AddToReadingListResponseSchema>;

export const ReadingListIdParamsSchema = z.object({ id: z.string().min(1).max(100) });

// ---------------------------------------------------------------------------
// Sources & health
// ---------------------------------------------------------------------------

export const SourceSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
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
// Errors
// ---------------------------------------------------------------------------

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
