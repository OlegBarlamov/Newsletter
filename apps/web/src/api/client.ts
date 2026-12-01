import type {
  Analysis,
  AnalyzeRequest,
  AnalyzeResponse,
  ErrorResponse,
  HistoryQuery,
  HistoryResponse,
  SearchResponse,
  SearchResult,
} from '@news-insight/shared';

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

/**
 * Fetch `/api<path>` and return the JSON body as `T`. Non-2xx responses become `ApiRequestError`.
 * The body is not checked at runtime: it comes from our own API, which shares these types.
 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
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
    const error = (body as Partial<ErrorResponse> | null)?.error;
    if (typeof error?.code === 'string' && typeof error.message === 'string') {
      throw new ApiRequestError(res.status, error.code, error.message);
    }
    throw new ApiRequestError(res.status, 'HTTP_ERROR', `Request failed (HTTP ${res.status})`);
  }
  if (body === null) {
    throw new ApiRequestError(res.status, 'BAD_RESPONSE', 'Unexpected response from the server.');
  }
  return body as T;
}

export const api = {
  /** An empty `q` returns the latest headlines; `before` is the previous page's `nextBefore`. */
  search: (q: string, before: string | undefined, signal?: AbortSignal) =>
    request<SearchResponse>(`/search${toQueryString({ q, before })}`, { signal }),
  /** Analyze a search result: its article fields and the signature the server gave it. */
  analyze: ({ url, title, sourceId, outlet, publishedAt, snippet, signature }: SearchResult) => {
    const body: AnalyzeRequest = { url, title, sourceId, outlet, publishedAt, snippet, signature };
    return request<AnalyzeResponse>('/analyses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
  history: (query: HistoryParams, signal?: AbortSignal) =>
    request<HistoryResponse>(`/analyses${toQueryString(query)}`, { signal }),
  analysis: (id: string, signal?: AbortSignal) =>
    request<Analysis>(`/analyses/${encodeURIComponent(id)}`, { signal }),
};
