import type { ContentStatus, SentimentLabel, SourceFetchStatus } from '@news-insight/shared';

// ---------------------------------------------------------------------------
// Persistence records (SPEC §4). These mirror table rows, not API DTOs: see `mappers.ts`.
// Ids are strings (integer ids are exposed as decimal strings). Timestamps are ISO 8601
// strings and are set by the caller, so repositories stay free of clocks.
// ---------------------------------------------------------------------------

/**
 * `articles` row. One per normalized URL. Ingestion and search store articles without content;
 * `contentText` / `contentStatus` are filled in when the article is analyzed.
 */
export interface ArticleRecord {
  id: string;
  url: string;
  urlNormalized: string;
  title: string;
  sourceId: string;
  outlet: string;
  publishedAt: string | null;
  /**
   * Ordering key for feeds and search (keyset on `sortAt`, `id`): `publishedAt`, or `fetchedAt`
   * when the source gives no date (callers may also clamp future dates to `fetchedAt`).
   */
  sortAt: string;
  snippet: string | null;
  /** The text that was sent to the LLM. Stored, never returned by the API. Null until analyzed. */
  contentText: string | null;
  /** Null until analyzed. */
  contentStatus: ContentStatus | null;
  fetchedAt: string;
}

/** `source_status` row (SPEC §4): the outcome of the last ingestion fetch of one source. */
export interface SourceStatusRecord {
  sourceId: string;
  /** When the source was last fetched (attempted). */
  lastFetchedAt: string;
  lastStatus: SourceFetchStatus;
  lastItems: number;
  /** User-safe message of the last failure, null on success. */
  lastError: string | null;
}

/** `analyses` row. At most one per article. */
export interface AnalysisRecord {
  id: string;
  articleId: string;
  tldr: string;
  keyPoints: string[];
  sentimentLabel: SentimentLabel;
  sentimentScore: number;
  sentimentRationale: string;
  inputTruncated: boolean;
  llmProvider: string;
  llmModel: string;
  createdAt: string;
}

export type NewArticle = Omit<ArticleRecord, 'id'>;
export type NewAnalysis = Omit<AnalysisRecord, 'id'>;

/** An analysis joined with its article (what history and detail views need). */
export interface AnalysisWithArticle {
  analysis: AnalysisRecord;
  article: ArticleRecord;
}

// ---------------------------------------------------------------------------
// Keyset pagination
// ---------------------------------------------------------------------------

/**
 * Position of an item in a newest-first list: a timestamp plus the id as a tie-breaker.
 * Repositories page with a keyset (`WHERE (at, id) < (:at, :id)`), never with an offset.
 */
export interface KeysetPosition {
  at: string;
  id: string;
}

export interface PageRequest {
  limit: number;
  /** Return items strictly after (older than) this position. */
  after?: KeysetPosition;
}

export interface Page<T> {
  items: T[];
  /** Position of the last item when more items follow, otherwise `null`. */
  next: KeysetPosition | null;
}

/**
 * Article search (search and Top stories). Only articles with `sortAt >= since` match.
 * `q` empty or unset = no keyword filter (the latest feed). Otherwise every term must match the
 * title or snippet: Postgres full-text search (`websearch_to_tsquery`) in the DB implementation,
 * case-insensitive substrings in memory.
 */
export interface ArticleSearchFilter {
  q?: string;
  since: string;
}

/** History filters. `q` matches the article title or the TL;DR, case-insensitive. */
export interface AnalysisFilter {
  q?: string;
  sentiment?: SentimentLabel;
  sourceId?: string;
}

// ---------------------------------------------------------------------------
// Repositories
// ---------------------------------------------------------------------------

export interface ArticleRepository {
  /** Insert, or update every field of the existing row with the same `urlNormalized` (id kept). */
  upsertByNormalizedUrl(article: NewArticle): Promise<ArticleRecord>;
  getById(id: string): Promise<ArticleRecord | null>;
  findByNormalizedUrl(urlNormalized: string): Promise<ArticleRecord | null>;
  /**
   * Insert the articles whose `urlNormalized` is not stored yet (and the first of any duplicates
   * within the batch); existing rows are left untouched. Returns how many rows were inserted.
   */
  insertManyIgnoreExisting(articles: NewArticle[]): Promise<number>;
  /** Newest first; keyset on (`sortAt`, `id`). */
  search(filter: ArticleSearchFilter, page: PageRequest): Promise<Page<ArticleRecord>>;
  /** Delete articles with `sortAt < before` that have no analysis (retention). Returns the count. */
  pruneUnanalyzed(before: string): Promise<number>;
}

export interface AnalysisRepository {
  /** Insert, or return the existing analysis for `articleId` unchanged (`created: false`). */
  insertIfAbsent(analysis: NewAnalysis): Promise<{ record: AnalysisRecord; created: boolean }>;
  getById(id: string): Promise<AnalysisWithArticle | null>;
  findByArticleId(articleId: string): Promise<AnalysisRecord | null>;
  /** Newest first; keyset on (`createdAt`, `id`). */
  list(filter: AnalysisFilter, page: PageRequest): Promise<Page<AnalysisWithArticle>>;
  /** Normalized URL -> analysis id, for the URLs that have been analyzed (search-result flags). */
  findIdsByNormalizedUrls(urlsNormalized: string[]): Promise<Map<string, string>>;
}

export interface SourceStatusRepository {
  /** Every stored row, in no particular order. */
  list(): Promise<SourceStatusRecord[]>;
  /** Insert or replace the row for `record.sourceId`. */
  upsert(record: SourceStatusRecord): Promise<void>;
}

export interface RepositorySet {
  articles: ArticleRepository;
  analyses: AnalysisRepository;
  sourceStatus: SourceStatusRepository;
}

export interface Repositories extends RepositorySet {
  /**
   * Run `fn` atomically: if it throws (or rejects), every write made through the given
   * repositories is rolled back and the error is rethrown.
   */
  transaction<T>(fn: (repos: RepositorySet) => Promise<T>): Promise<T>;
}
