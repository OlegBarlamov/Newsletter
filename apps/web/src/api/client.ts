import {
  AnalysisSchema,
  AnalyzeResponseSchema,
  ErrorResponseSchema,
  HistoryResponseSchema,
  SearchResponseSchema,
  SourcesResponseSchema,
  type ArticleRef,
  type HistoryQuery,
} from '@news-insight/shared';
import type { z } from 'zod';

/** History query params as the client sends them: all optional, the server applies defaults. */
export type HistoryParams = Partial<HistoryQuery>;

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

/** Fetch `/api<path>`, turn non-2xx responses into `ApiRequestError`, and validate the body. */
async function request<S extends z.ZodType>(
  schema: S,
  path: string,
  init?: RequestInit,
): Promise<z.output<S>> {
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
    const error = ErrorResponseSchema.safeParse(body);
    if (error.success) {
      throw new ApiRequestError(res.status, error.data.error.code, error.data.error.message);
    }
    throw new ApiRequestError(res.status, 'HTTP_ERROR', `Request failed (HTTP ${res.status})`);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiRequestError(res.status, 'BAD_RESPONSE', 'Unexpected response from the server.');
  }
  return parsed.data;
}

export const api = {
  sources: () => request(SourcesResponseSchema, '/sources'),
  /** An empty `q` returns the latest headlines. */
  search: (q: string, signal?: AbortSignal) =>
    request(SearchResponseSchema, `/search${toQueryString({ q })}`, { signal }),
  analyze: (article: ArticleRef) =>
    request(AnalyzeResponseSchema, '/analyses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(article),
    }),
  history: (query: HistoryParams, signal?: AbortSignal) =>
    request(HistoryResponseSchema, `/analyses${toQueryString(query)}`, { signal }),
  analysis: (id: string, signal?: AbortSignal) =>
    request(AnalysisSchema, `/analyses/${encodeURIComponent(id)}`, { signal }),
};
