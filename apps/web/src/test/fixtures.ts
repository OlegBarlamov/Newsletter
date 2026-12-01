/**
 * Response builders for mocked fetch. Every builder parses its output with the shared schema,
 * so a fixture that drifts from the API contract fails the test that uses it.
 */
import {
  AnalysisSchema,
  AnalyzeResponseSchema,
  ErrorResponseSchema,
  ERROR_STATUS,
  HistoryResponseSchema,
  RefreshResponseSchema,
  SearchResponseSchema,
  SourcesResponseSchema,
  type Analysis,
  type ErrorCode,
  type RefreshSourceResult,
  type SearchResult,
  type SearchWarning,
  type SourceStatus,
  type SourceSummary,
} from '@news-insight/shared';
import { json } from './renderApp';

export const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const article = (n: number, overrides: Partial<SearchResult> = {}): SearchResult => ({
  url: `https://example.com/${n}`,
  title: `Story ${n}`,
  sourceId: 'mock-wire',
  outlet: 'Northwind Herald',
  publishedAt: new Date(Date.now() - (n + 1) * 3_600_000).toISOString(),
  snippet: `Snippet ${n}.`,
  ...overrides,
});

export const searchPage = (
  results: SearchResult[],
  nextCursor: string | null = null,
  warnings: SearchWarning[] = [],
) => json(SearchResponseSchema.parse({ results, warnings, nextCursor }));

export const analysis = (overrides: Partial<Analysis> = {}): Analysis =>
  AnalysisSchema.parse({
    id: '1',
    tldr: 'The library opened.',
    keyPoints: ['One.', 'Two.', 'Three.'],
    sentiment: { label: 'positive', score: 0.8, rationale: 'Upbeat tone.' },
    article: article(1, { title: 'Solar library opens' }),
    contentStatus: 'full',
    inputTruncated: false,
    llmProvider: 'mock',
    llmModel: 'mock-lexicon-v1',
    createdAt: minutesAgo(1),
    ...overrides,
  });

/** `GET /api/analyses/:id`. */
export const analysisResponse = (a: Analysis) => json(AnalysisSchema.parse(a));

export const analyzeResponse = (a: Analysis = analysis(), cached = false) =>
  json(AnalyzeResponseSchema.parse({ analysis: a, cached }));

export const historyPage = (items: Analysis[], nextCursor: string | null = null) =>
  json(HistoryResponseSchema.parse({ items, nextCursor }));

export const NEVER_FETCHED: SourceStatus = {
  lastFetchedAt: null,
  lastStatus: null,
  lastItems: null,
  lastError: null,
};

export const source = (
  id: string,
  name: string,
  status: Partial<SourceStatus> = {},
  enabled = true,
): SourceSummary => ({ id, name, enabled, status: { ...NEVER_FETCHED, ...status } });

export const sourcesResponse = (sources: SourceSummary[]) =>
  json(SourcesResponseSchema.parse({ sources }));

export const refreshResponse = (sources: RefreshSourceResult[]) =>
  json(RefreshResponseSchema.parse({ sources }));

/** An API error in the shared `{ error: { code, message } }` shape, with its contract status. */
export const apiError = (code: ErrorCode, message = `${code} message`, headers?: HeadersInit) =>
  json(ErrorResponseSchema.parse({ error: { code, message } }), ERROR_STATUS[code], headers);
