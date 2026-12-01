import {
  AnalysisSchema,
  AnalyzeResponseSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  HistoryResponseSchema,
  RefreshResponseSchema,
  SearchResponseSchema,
  SourcesResponseSchema,
  type ArticleRef,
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
    /** Seconds from the `Retry-After` header (429/503), when the server sends one. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** `Retry-After` in seconds (delta form only; HTTP dates are ignored). */
function parseRetryAfter(res: Response): number | undefined {
  const value = res.headers.get('retry-after');
  if (!value || !/^\d+$/.test(value.trim())) return undefined;
  return Number(value);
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
    const retryAfter = parseRetryAfter(res);
    const parsed = ErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      const { code, message } = parsed.data.error;
      throw new ApiRequestError(res.status, code, message, retryAfter);
    }
    throw new ApiRequestError(
      res.status,
      'HTTP_ERROR',
      `Request failed (HTTP ${res.status})`,
      retryAfter,
    );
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
  /** The Refresh button: no body; the server applies the per-source cooldown. */
  refreshFeed: () => request(RefreshResponseSchema, '/feed/refresh', { method: 'POST' }),
  analyze: (article: ArticleRef) =>
    request(AnalyzeResponseSchema, '/analyses', jsonBody('POST', article)),
  history: (query: HistoryParams, signal?: AbortSignal) =>
    request(HistoryResponseSchema, `/analyses${toQueryString(query)}`, { signal }),
  analysis: (id: string, signal?: AbortSignal) =>
    request(AnalysisSchema, `/analyses/${encodeURIComponent(id)}`, { signal }),
};
