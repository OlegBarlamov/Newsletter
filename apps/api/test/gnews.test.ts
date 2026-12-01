import { describe, expect, it, vi } from 'vitest';
import { GNewsSource } from '../src/sources/gnews/gnewsSource';
import { SourceError } from '../src/sources/types';

const API_KEY = 'test-key-123';

const article = {
  title: 'Chips rally',
  description: 'Shares rose.',
  content: 'Shares rose sharply... [1234 chars]',
  url: 'https://example.com/chips',
  image: 'https://example.com/chips.jpg',
  publishedAt: '2026-11-30T10:00:00Z',
  source: { name: 'Example News', url: 'https://example.com' },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubSource(response: typeof globalThis.fetch, timeoutMs?: number) {
  const fetch = vi.fn<typeof globalThis.fetch>(response);
  return { fetch, source: new GNewsSource({ apiKey: API_KEY, fetch, timeoutMs }) };
}

async function expectSourceError(promise: Promise<unknown>, message: string) {
  const err = await promise.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(SourceError);
  expect((err as Error).message).toBe(message);
  expect((err as Error).message).not.toContain(API_KEY);
}

describe('GNewsSource', () => {
  it('latest builds the top-headlines URL and maps fields', async () => {
    const { fetch, source } = stubSource(async () =>
      jsonResponse({ totalArticles: 1, articles: [article] }),
    );

    const articles = await source.latest({ limit: 10 });

    const url = new URL(String(fetch.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe('https://gnews.io/api/v4/top-headlines');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      category: 'general',
      lang: 'en',
      max: '10',
      apikey: API_KEY,
    });
    expect(articles).toEqual([
      {
        url: 'https://example.com/chips',
        title: 'Chips rally',
        sourceId: 'gnews',
        outlet: 'Example News',
        publishedAt: '2026-11-30T10:00:00.000Z',
        snippet: 'Shares rose.',
      },
    ]);
  });

  it('search encodes the query and quotes words with special characters', async () => {
    const { fetch, source } = stubSource(async () =>
      jsonResponse({ totalArticles: 0, articles: [] }),
    );

    await source.search('AI & chips C++', { limit: 5, before: '2026-11-30T10:00:00.000Z' });

    const url = new URL(String(fetch.mock.calls[0]![0]));
    expect(url.pathname).toBe('/api/v4/search');
    expect(url.search).toContain('q=AI+%22%26%22+chips+%22C%2B%2B%22');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'AI "&" chips "C++"',
      max: '5',
      sortby: 'publishedAt',
      // `before` minus one second: GNews `to` is inclusive.
      to: '2026-11-30T09:59:59Z',
      lang: 'en',
      apikey: API_KEY,
    });
  });

  it('drops invalid items instead of failing the response', async () => {
    const { source } = stubSource(async () =>
      jsonResponse({
        totalArticles: 3,
        articles: [
          article,
          { ...article, url: 'not a url' },
          { ...article, title: undefined },
          { ...article, url: 'https://example.com/b', publishedAt: 'garbage', description: '' },
        ],
      }),
    );

    const articles = await source.latest({ limit: 10 });

    expect(articles.map((a) => a.url)).toEqual([
      'https://example.com/chips',
      'https://example.com/b',
    ]);
    expect(articles[1]).toMatchObject({ publishedAt: null, snippet: null });
  });

  it('maps 403 quota and 401 responses to friendly SourceErrors', async () => {
    const quota = stubSource(async () =>
      jsonResponse({ errors: ['You have reached your daily quota.'] }, 403),
    );
    await expectSourceError(quota.source.latest({ limit: 10 }), 'GNews daily limit reached');

    const badKey = stubSource(async () =>
      jsonResponse({ errors: ["The API key doesn't match any account."] }, 401),
    );
    await expectSourceError(badKey.source.search('ai', { limit: 10 }), 'GNews API key is invalid');

    const rate = stubSource(async () => jsonResponse({ errors: ['Too many requests'] }, 429));
    await expectSourceError(rate.source.latest({ limit: 10 }), 'GNews rate limit reached');
  });

  it('turns a timeout, a network error and invalid JSON into SourceErrors', async () => {
    const slow = stubSource(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
      20,
    );
    await expectSourceError(slow.source.latest({ limit: 10 }), 'GNews timed out');

    const down = stubSource(async () => {
      throw new TypeError(`fetch failed for https://gnews.io/?apikey=${API_KEY}`);
    });
    await expectSourceError(down.source.latest({ limit: 10 }), 'GNews is unavailable right now');

    const html = stubSource(async () => new Response('<html>oops</html>', { status: 200 }));
    await expectSourceError(html.source.latest({ limit: 10 }), 'GNews is unavailable right now');
  });
});
