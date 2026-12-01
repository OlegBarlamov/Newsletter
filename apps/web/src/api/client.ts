import {
  AddToReadingListResponseSchema,
  AnalysisDetailSchema,
  AnalyzeResponseSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  HistoryResponseSchema,
  ReadingListResponseSchema,
  SearchResponseSchema,
  SourcesResponseSchema,
  type ArticleRef,
  type ArticleSnapshot,
  type HistoryQuery,
  type SearchQuery,
} from '@news-insight/shared';
import type { z } from 'zod';

/** Query params as the client sends them: everything optional, server applies defaults. */
type Params<T> = { [K in keyof T]?: T[K] };
export type SearchParams = Params<SearchQuery>;
export type HistoryParams = Params<HistoryQuery>;

/** An API failure carrying the server's `{ error: { code, message } }` payload. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

function toQueryString(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/** Fetch, and turn non-2xx responses into `ApiRequestError`. Returns the parsed JSON body. */
async function send(path: string, init?: RequestInit): Promise<{ res: Response; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Is the API running?',
    );
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      throw new ApiRequestError(res.status, parsed.data.error.code, parsed.data.error.message);
    }
    throw new ApiRequestError(res.status, 'HTTP_ERROR', `Request failed (HTTP ${res.status})`);
  }
  return { res, body };
}

async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  init?: RequestInit,
): Promise<z.output<S>> {
  const { res, body } = await send(path, init);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiRequestError(res.status, 'BAD_RESPONSE', 'Unexpected response from the server.');
  }
  return parsed.data;
}

const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  health: () => request(HealthResponseSchema, '/health'),
  sources: () => request(SourcesResponseSchema, '/sources'),
  search: (query: SearchParams, signal?: AbortSignal) =>
    request(SearchResponseSchema, `/search${toQueryString(query)}`, { signal }),
  analyze: (article: ArticleRef) =>
    request(AnalyzeResponseSchema, '/analyses', jsonBody('POST', article)),
  history: (query: HistoryParams, signal?: AbortSignal) =>
    request(HistoryResponseSchema, `/analyses${toQueryString(query)}`, { signal }),
  analysis: (id: string, signal?: AbortSignal) =>
    request(AnalysisDetailSchema, `/analyses/${encodeURIComponent(id)}`, { signal }),
  readingList: (query: { cursor?: string; limit?: number }, signal?: AbortSignal) =>
    request(ReadingListResponseSchema, `/reading-list${toQueryString(query)}`, { signal }),
  addToReadingList: (article: ArticleSnapshot) =>
    request(AddToReadingListResponseSchema, '/reading-list', jsonBody('PUT', article)),
  removeFromReadingList: async (id: string) => {
    await send(`/reading-list/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};

export const isCursorExpired = (error: unknown) =>
  error instanceof ApiRequestError && error.status === 410;
