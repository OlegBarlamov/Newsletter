import type { ArticleRef } from '@news-insight/shared';
import { parseArticleRef } from '../../lib/validate';
import { type NewsSource, type SourceRequest, SourceError } from '../types';

const BASE_URL = 'https://gnews.io/api/v4';

/** One item of a GNews response (only the fields we use). */
interface GNewsArticle {
  title?: string;
  description?: string | null;
  url?: string;
  publishedAt?: string | null;
  source?: { name?: string | null } | null;
}

export interface GNewsSourceOptions {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  lang?: string;
}

/** GNews (https://docs.gnews.io): top headlines and keyword search. */
export class GNewsSource implements NewsSource {
  readonly id = 'gnews';
  readonly name = 'GNews';
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly lang: string;

  constructor(options: GNewsSourceOptions) {
    this.apiKey = options.apiKey;
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.lang = options.lang ?? 'en';
  }

  latest({ limit, before, signal }: SourceRequest): Promise<ArticleRef[]> {
    const params = { category: 'general', max: String(limit), ...toParam(before) };
    return this.get('top-headlines', params, signal);
  }

  search(query: string, { limit, before, signal }: SourceRequest): Promise<ArticleRef[]> {
    const params = {
      q: toGNewsQuery(query),
      max: String(limit),
      sortby: 'publishedAt',
      ...toParam(before),
    };
    return this.get('search', params, signal);
  }

  private async get(
    endpoint: string,
    params: Record<string, string>,
    callerSignal?: AbortSignal,
  ): Promise<ArticleRef[]> {
    const query = new URLSearchParams({ ...params, lang: this.lang, apikey: this.apiKey });
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
    let body: unknown;
    try {
      const res = await this.fetchFn(`${BASE_URL}/${endpoint}?${query}`, { signal });
      if (!res.ok) throw new SourceError(statusMessage(res.status, await res.text()));
      body = await res.json();
    } catch (err) {
      // Error messages may contain the request URL (and so the key); never pass them on.
      if (err instanceof SourceError || callerSignal?.aborted) throw err;
      if (timeout.aborted) throw new SourceError('GNews timed out', { cause: err });
      throw new SourceError('GNews is unavailable right now', { cause: err });
    }
    const articles = (body as { articles?: unknown } | null)?.articles;
    if (!Array.isArray(articles)) throw new SourceError('GNews is unavailable right now');
    return articles.flatMap((item: GNewsArticle) => {
      const article = toArticle(item);
      return article ? [article] : [];
    });
  }
}

/**
 * GNews `to` means "published at or before" and its timestamps have whole seconds, so one second
 * earlier than `before` gives "strictly before".
 */
function toParam(before: string | undefined): { to?: string } {
  if (!before) return {};
  const to = new Date(Date.parse(before) - 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return { to };
}

/** Maps one GNews article; returns null (the item is dropped) when it is not a valid ArticleRef. */
function toArticle(item: GNewsArticle): ArticleRef | null {
  const date = item?.publishedAt ? new Date(item.publishedAt) : null;
  try {
    return parseArticleRef({
      url: item?.url,
      title: item?.title,
      sourceId: 'gnews',
      outlet: item?.source?.name ?? '',
      publishedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      snippet: item?.description || null,
    });
  } catch {
    return null;
  }
}

/**
 * GNews treats a word with any character other than a letter or digit as syntax unless it is
 * quoted (docs: query-syntax). Plain keyword input gets each such word quoted; a query that
 * already contains quotes is assumed to be written in GNews syntax and is sent as is.
 */
export function toGNewsQuery(query: string): string {
  if (query.includes('"')) return query;
  return query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (/^[\p{L}\p{N}]+$/u.test(word) ? word : `"${word}"`))
    .join(' ');
}

/** Status codes per https://docs.gnews.io/error-handling. */
function statusMessage(status: number, body: string): string {
  if (status === 401) return 'GNews API key is invalid';
  if (status === 403) {
    return /quota|limit/i.test(body) ? 'GNews daily limit reached' : 'GNews API key is invalid';
  }
  if (status === 429) return 'GNews rate limit reached';
  if (status === 400) return 'GNews rejected the request';
  return 'GNews is unavailable right now';
}
