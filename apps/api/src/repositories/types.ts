import type { ContentStatus, SentimentLabel } from '@news-insight/shared';

// ---------------------------------------------------------------------------
// Persistence records (SPEC §6). These mirror table rows, not API DTOs: see `mappers.ts`.
// Ids are strings (SQLite integer ids are exposed as decimal strings). Timestamps are ISO 8601
// strings and are set by the caller, so repositories stay free of clocks.
// ---------------------------------------------------------------------------

/** `articles` row. One per normalized URL. */
export interface ArticleRecord {
  id: string;
  url: string;
  urlNormalized: string;
  title: string;
  sourceId: string;
  outlet: string;
  publishedAt: string | null;
  snippet: string | null;
  /** The text that was (or would be) sent to the LLM. Stored, never returned by the API. */
  contentText: string | null;
  contentStatus: ContentStatus;
  fetchedAt: string;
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

/** `reading_list` row: a snapshot of the article at the time it was saved. */
export interface ReadingListRecord {
  id: string;
  urlNormalized: string;
  url: string;
  title: string;
  sourceId: string;
  outlet: string;
  publishedAt: string | null;
  snippet: string | null;
  addedAt: string;
}

export type NewArticle = Omit<ArticleRecord, 'id'>;
export type NewAnalysis = Omit<AnalysisRecord, 'id'>;
export type NewReadingListEntry = Omit<ReadingListRecord, 'id'>;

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

export interface ReadingListRepository {
  /** Insert, or return the existing entry with the same `urlNormalized` unchanged. */
  add(entry: NewReadingListEntry): Promise<{ record: ReadingListRecord; created: boolean }>;
  /** `false` if no entry has this id. */
  remove(id: string): Promise<boolean>;
  /** Newest-added first; keyset on (`addedAt`, `id`). */
  list(page: PageRequest): Promise<Page<ReadingListRecord>>;
  count(): Promise<number>;
  /** Normalized URL -> entry id, for the URLs that are saved (search-result flags). */
  findIdsByNormalizedUrls(urlsNormalized: string[]): Promise<Map<string, string>>;
}

export interface RepositorySet {
  articles: ArticleRepository;
  analyses: AnalysisRepository;
  readingList: ReadingListRepository;
}

export interface Repositories extends RepositorySet {
  /**
   * Run `fn` atomically: if it throws (or rejects), every write made through the given
   * repositories is rolled back and the error is rethrown.
   */
  transaction<T>(fn: (repos: RepositorySet) => Promise<T>): Promise<T>;
}
