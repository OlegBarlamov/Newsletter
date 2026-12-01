import type {
  AddToReadingListResponse,
  AnalysisDetail,
  AnalyzeResponse,
  ArticleRef,
  ErrorResponse,
  HealthResponse,
  HistoryResponse,
  ReadingListResponse,
  SearchResponse,
} from '@news-insight/shared';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '@news-insight/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { normalizeUrl } from '../src/lib/url';
import { createInMemoryRepositories } from '../src/repositories/inMemory';
import type { Repositories } from '../src/repositories/types';
import { SearchSnapshotCache } from '../src/services/searchSnapshotCache';

type App = Awaited<ReturnType<typeof buildApp>>;

const article = (overrides: Partial<ArticleRef> = {}): ArticleRef => ({
  url: 'https://example.com/test/positive-story',
  title: 'Library opens with record attendance',
  sourceId: 'mock-wire',
  outlet: 'Test Outlet',
  publishedAt: new Date().toISOString(),
  snippet: 'The new library opens to praise and record growth in visitors.',
  ...overrides,
});

describe('API (mock services)', () => {
  let app: App;
  /** Clock for the search snapshot cache, so tests can expire snapshots. */
  let nowMs: number;

  beforeEach(async () => {
    nowMs = Date.now();
    app = await buildApp({
      mockLatencyMs: 0,
      searchSnapshots: new SearchSnapshotCache({ ttlMs: 5 * 60_000, now: () => nowMs }),
    });
  });
  afterEach(async () => {
    await app.close();
  });

  const analyze = async (body: unknown) =>
    app.inject({ method: 'POST', url: '/api/analyses', payload: body as object });

  it('GET /api/health reports provider and enabled sources', async () => {
    const res = await app.inject('/api/health');
    expect(res.statusCode).toBe(200);
    const body = res.json<HealthResponse>();
    expect(body.status).toBe('ok');
    expect(body.llm.provider).toBe('mock');
    expect(body.sources.length).toBeGreaterThan(0);
  });

  it('GET /api/search filters by keyword, newest first', async () => {
    const all = (await app.inject('/api/search?q=&limit=50')).json<SearchResponse>();
    expect(all.results.length).toBeGreaterThanOrEqual(40);
    expect(all.nextCursor).toBeNull();
    const times = all.results.map((r) => Date.parse(r.publishedAt ?? '') || 0);
    expect(times).toEqual([...times].sort((a, b) => b - a));

    const res = await app.inject('/api/search?q=AI');
    expect(res.statusCode).toBe(200);
    const body = res.json<SearchResponse>();
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.results.length).toBeLessThan(all.results.length);
    for (const r of body.results) {
      expect(`${r.title} ${r.snippet}`.toLowerCase()).toContain('ai');
    }
    expect(body.warnings).toEqual([]);
  });

  it('GET /api/search returns a warning when q contains "fail"', async () => {
    const body = (await app.inject('/api/search?q=fail')).json<SearchResponse>();
    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]?.message).toMatch(/simulated failure/);
  });

  it('GET /api/search ignores a legacy days param (no 400, no effect)', async () => {
    const plain = await app.inject('/api/search?limit=50');
    for (const days of ['7', '999', 'abc']) {
      const res = await app.inject(`/api/search?days=${days}&limit=50`);
      expect(res.statusCode).toBe(200);
      expect(res.json<SearchResponse>().results.map((r) => r.url)).toEqual(
        plain.json<SearchResponse>().results.map((r) => r.url),
      );
    }
  });

  it('GET /api/search rejects an invalid limit with the error shape', async () => {
    const res = await app.inject('/api/search?limit=0');
    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorResponse>().error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/analyses analyzes once, then returns cached for the same URL', async () => {
    const first = await analyze(article());
    expect(first.statusCode).toBe(200);
    const a = first.json<AnalyzeResponse>();
    expect(a.cached).toBe(false);
    expect(a.analysis.keyPoints.length).toBeGreaterThanOrEqual(3);
    expect(a.analysis.contentStatus).toBe('partial');

    // Same article, URL differs only by tracking params / fragment / trailing slash.
    const second = await analyze(
      article({ url: 'https://EXAMPLE.com/test/positive-story/?utm_source=x#top' }),
    );
    const b = second.json<AnalyzeResponse>();
    expect(b.cached).toBe(true);
    expect(b.analysis.id).toBe(a.analysis.id);
  });

  const searchPage = async (url: string) => {
    const res = await app.inject(url);
    expect(res.statusCode).toBe(200);
    return res.json<SearchResponse>();
  };

  it('GET /api/search with an empty q returns the latest feed, paged with a cursor', async () => {
    const first = await searchPage('/api/search');
    expect(first.results).toHaveLength(DEFAULT_PAGE_SIZE); // default limit
    expect(first.nextCursor).toEqual(expect.any(String));
    // No keyword filter: every source shows up.
    expect(new Set(first.results.map((r) => r.sourceId)).size).toBeGreaterThan(1);

    const pages = [first];
    let cursor = first.nextCursor;
    while (cursor) {
      const page = await searchPage(`/api/search?cursor=${cursor}`);
      expect(page.warnings).toEqual([]);
      pages.push(page);
      cursor = page.nextCursor;
    }
    expect(pages.at(-1)?.nextCursor).toBeNull();

    const results = pages.flatMap((p) => p.results);
    const urls = results.map((r) => normalizeUrl(r.url));
    expect(new Set(urls).size).toBe(urls.length); // no duplicates across pages
    const times = results.map((r) => Date.parse(r.publishedAt ?? '') || 0);
    expect(times).toEqual([...times].sort((a, b) => b - a)); // newest first across pages

    // Same as fetching everything in one go.
    const everything = await searchPage(`/api/search?limit=${MAX_PAGE_SIZE}`);
    expect(everything.nextCursor).toBeNull(); // the whole feed fits in one max-size page
    expect(results.map((r) => r.url)).toEqual(everything.results.map((r) => r.url));
    expect(pages.length).toBe(Math.ceil(everything.results.length / DEFAULT_PAGE_SIZE));
    expect(pages.length).toBeGreaterThan(2); // the feed really spans several default pages
  });

  it('GET /api/search returns warnings with the first page only', async () => {
    const first = await searchPage('/api/search?q=fail&limit=5');
    expect(first.warnings).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = await searchPage(`/api/search?q=fail&limit=5&cursor=${first.nextCursor}`);
    expect(second.warnings).toEqual([]);
  });

  it('GET /api/search returns 410 for an expired cursor and 400 for a malformed one', async () => {
    const first = await searchPage('/api/search');
    nowMs += 5 * 60_000 + 1;
    const expired = await app.inject(`/api/search?cursor=${first.nextCursor}`);
    expect(expired.statusCode).toBe(410);
    expect(expired.json<ErrorResponse>().error.code).toBe('CURSOR_EXPIRED');

    const unknown = Buffer.from(
      JSON.stringify({ searchId: 'nope', offset: DEFAULT_PAGE_SIZE }),
    ).toString('base64url');
    expect((await app.inject(`/api/search?cursor=${unknown}`)).statusCode).toBe(410);

    const malformed = await app.inject('/api/search?cursor=not-a-cursor');
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json<ErrorResponse>().error.code).toBe('INVALID_CURSOR');

    expect((await app.inject(`/api/search?limit=${MAX_PAGE_SIZE + 1}`)).statusCode).toBe(400);
  });

  it('search results carry analysisId once analyzed', async () => {
    const { results } = (await app.inject('/api/search?q=solar')).json<SearchResponse>();
    const target = results[0]!;
    const { analysis } = (await analyze(target)).json<AnalyzeResponse>();
    const after = (await app.inject('/api/search?q=solar')).json<SearchResponse>();
    expect(
      after.results.find((r) => normalizeUrl(r.url) === normalizeUrl(target.url))?.analysisId,
    ).toBe(analysis.id);
  });

  it('uses full text when provided', async () => {
    const res = await analyze(
      article({ url: 'https://example.com/x/full', fullText: 'One. Two. Three. Four.' }),
    );
    expect(res.json<AnalyzeResponse>().analysis.contentStatus).toBe('full');
  });

  it('returns 422 when there is no usable content', async () => {
    const res = await analyze(article({ url: 'https://example.com/x/empty', snippet: null }));
    expect(res.statusCode).toBe(422);
    expect(res.json<ErrorResponse>().error.code).toBe('NO_CONTENT');
  });

  it('GET /api/analyses filters by sentiment, source and text', async () => {
    await analyze(article());
    await analyze(
      article({
        url: 'https://example.com/test/negative-story',
        title: 'Storm damage causes losses',
        sourceId: 'mock-feed',
        snippet: 'The storm caused damage and losses; officials warn of delays.',
      }),
    );

    const all = (await app.inject('/api/analyses')).json<HistoryResponse>();
    expect(all.items).toHaveLength(2);
    expect(all.nextCursor).toBeNull();

    const negative = (await app.inject('/api/analyses?sentiment=negative')).json<HistoryResponse>();
    expect(negative.items.map((i) => i.article.title)).toEqual(['Storm damage causes losses']);

    const positive = (await app.inject('/api/analyses?sentiment=positive')).json<HistoryResponse>();
    expect(positive.items).toHaveLength(1);
    expect(positive.items[0]?.sentiment.label).toBe('positive');

    const bySource = (await app.inject('/api/analyses?sourceId=mock-feed')).json<HistoryResponse>();
    expect(bySource.items).toHaveLength(1);

    const byText = (await app.inject('/api/analyses?q=library&sentiment=')).json<HistoryResponse>();
    expect(byText.items).toHaveLength(1);

    const bad = await app.inject('/api/analyses?sentiment=angry');
    expect(bad.statusCode).toBe(400);
  });

  it('GET /api/analyses pages newest first with a keyset cursor', async () => {
    for (const n of [1, 2, 3, 4, 5]) {
      await analyze(article({ url: `https://example.com/test/story-${n}`, title: `Story ${n}` }));
    }
    const titles: string[] = [];
    let cursor: string | null = '';
    let pages = 0;
    do {
      const res = await app.inject(`/api/analyses?limit=2&cursor=${cursor ?? ''}`);
      expect(res.statusCode).toBe(200);
      const page: HistoryResponse = res.json<HistoryResponse>();
      titles.push(...page.items.map((i) => i.article.title));
      cursor = page.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(titles).toEqual(['Story 5', 'Story 4', 'Story 3', 'Story 2', 'Story 1']);

    // Filters combine with paging.
    const filtered = (await app.inject('/api/analyses?q=story&limit=4')).json<HistoryResponse>();
    expect(filtered.items).toHaveLength(4);
    expect(filtered.nextCursor).not.toBeNull();

    const bad = await app.inject('/api/analyses?cursor=%%%');
    expect(bad.statusCode).toBe(400);
    expect(bad.json<ErrorResponse>().error.code).toBe('INVALID_CURSOR');
  });

  it('GET /api/analyses/:id returns the record, or 404 with the error shape', async () => {
    const { analysis } = (await analyze(article())).json<AnalyzeResponse>();
    const ok = await app.inject(`/api/analyses/${analysis.id}`);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual(analysis);

    const missing = await app.inject('/api/analyses/does-not-exist');
    expect(missing.statusCode).toBe(404);
    expect(missing.json<ErrorResponse>()).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    });
  });

  it('POST /api/analyses with an invalid body returns 400 with the error shape', async () => {
    const res = await analyze({ url: 'not-a-url', title: '' });
    expect(res.statusCode).toBe(400);
    const body = res.json<ErrorResponse>();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message.length).toBeGreaterThan(0);

    const ftp = await analyze(article({ url: 'ftp://example.com/file' }));
    expect(ftp.statusCode).toBe(400);
  });

  it('malformed JSON and unknown routes use the error shape', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/analyses',
      headers: { 'content-type': 'application/json' },
      payload: '{not json',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorResponse>().error.message).toBeTruthy();

    const unknown = await app.inject('/api/nope');
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json<ErrorResponse>().error.code).toBe('NOT_FOUND');
  });

  describe('To Read list', () => {
    const put = (body: unknown) =>
      app.inject({ method: 'PUT', url: '/api/reading-list', payload: body as object });

    it('PUT is idempotent by normalized URL and never stores fullText', async () => {
      const first = await put(article({ fullText: 'Long body.' }));
      expect(first.statusCode).toBe(201);
      const a = first.json<AddToReadingListResponse>();
      expect(a.created).toBe(true);
      expect(a.item.article.title).toBe('Library opens with record attendance');
      expect(a.item.article).not.toHaveProperty('fullText');
      expect(a.item.addedAt).toEqual(expect.any(String));

      const second = await put(
        article({ url: 'https://EXAMPLE.com/test/positive-story/?utm_x=1' }),
      );
      expect(second.statusCode).toBe(200);
      const b = second.json<AddToReadingListResponse>();
      expect(b).toEqual({ item: a.item, created: false });

      const list = (await app.inject('/api/reading-list')).json<ReadingListResponse>();
      expect(list.items).toHaveLength(1);
      expect(list.total).toBe(1);

      expect((await put({ url: 'nope' })).statusCode).toBe(400);
    });

    it('GET pages newest-added first and carries analysisId', async () => {
      for (const n of [1, 2, 3]) {
        await put(article({ url: `https://example.com/test/saved-${n}`, title: `Saved ${n}` }));
      }
      const { analysis } = (
        await analyze(article({ url: 'https://example.com/test/saved-2', title: 'Saved 2' }))
      ).json<AnalyzeResponse>();

      const page1 = (await app.inject('/api/reading-list?limit=2')).json<ReadingListResponse>();
      expect(page1.items.map((i) => i.article.title)).toEqual(['Saved 3', 'Saved 2']);
      expect(page1.items[1]?.analysisId).toBe(analysis.id);
      expect(page1.items[0]).not.toHaveProperty('analysisId');
      expect(page1.total).toBe(3);

      const page2 = (
        await app.inject(`/api/reading-list?limit=2&cursor=${page1.nextCursor}`)
      ).json<ReadingListResponse>();
      expect(page2.items.map((i) => i.article.title)).toEqual(['Saved 1']);
      expect(page2.nextCursor).toBeNull();
    });

    it('DELETE returns 204, then 404 with the error shape', async () => {
      const { item } = (await put(article())).json<AddToReadingListResponse>();
      const del = await app.inject({ method: 'DELETE', url: `/api/reading-list/${item.id}` });
      expect(del.statusCode).toBe(204);
      expect(del.body).toBe('');

      const again = await app.inject({ method: 'DELETE', url: `/api/reading-list/${item.id}` });
      expect(again.statusCode).toBe(404);
      expect(again.json<ErrorResponse>().error.code).toBe('NOT_FOUND');

      const list = (await app.inject('/api/reading-list')).json<ReadingListResponse>();
      expect(list).toEqual({ items: [], nextCursor: null, total: 0 });
    });

    it('search results and analysis detail carry readingListId', async () => {
      const { results } = await searchPage('/api/search?q=solar');
      const target = results[0]!;
      expect(target).not.toHaveProperty('readingListId');
      const { item } = (await put(target)).json<AddToReadingListResponse>();

      const after = await searchPage('/api/search?q=solar');
      expect(after.results[0]?.readingListId).toBe(item.id);

      const { analysis } = (await analyze(target)).json<AnalyzeResponse>();
      const detail = (await app.inject(`/api/analyses/${analysis.id}`)).json<AnalysisDetail>();
      expect(detail.readingListId).toBe(item.id);
    });

    it('flags reflect the current state on later pages of a snapshot', async () => {
      const first = await searchPage('/api/search');
      const second = await searchPage(`/api/search?cursor=${first.nextCursor}`);
      const target = second.results[0]!;
      const { item } = (await put(target)).json<AddToReadingListResponse>();
      const again = await searchPage(`/api/search?cursor=${first.nextCursor}`);
      expect(again.results[0]?.readingListId).toBe(item.id);
    });
  });
});

describe('repositories option', () => {
  it('persists through the given repositories (shared across app instances)', async () => {
    const repositories = createInMemoryRepositories();
    const first = await buildApp({ repositories, mockLatencyMs: 0 });
    const second = await buildApp({ repositories, mockLatencyMs: 0 });
    try {
      const payload = article();
      const a = (
        await first.inject({ method: 'POST', url: '/api/analyses', payload })
      ).json<AnalyzeResponse>();
      expect(a.cached).toBe(false);

      const stored = await repositories.articles.findByNormalizedUrl(normalizeUrl(payload.url));
      expect(stored).toMatchObject({ title: payload.title, contentStatus: 'partial' });
      expect(stored?.contentText).toBe(payload.snippet);

      const b = (
        await second.inject({ method: 'POST', url: '/api/analyses', payload })
      ).json<AnalyzeResponse>();
      expect(b).toEqual({ analysis: a.analysis, cached: true });
      expect((await second.inject(`/api/analyses/${a.analysis.id}`)).json()).toEqual(a.analysis);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it('rolls back the article when saving the analysis fails', async () => {
    const repositories = createInMemoryRepositories();
    // Fails after `fn` has written the article and analysis, like a failing COMMIT would.
    const failing: Repositories = {
      ...repositories,
      transaction: (fn) =>
        repositories.transaction(async (tx) => {
          await fn(tx);
          throw new Error('disk full');
        }),
    };
    const app = await buildApp({ repositories: failing, mockLatencyMs: 0 });
    try {
      const res = await app.inject({ method: 'POST', url: '/api/analyses', payload: article() });
      expect(res.statusCode).toBe(500);
      expect(res.json<ErrorResponse>().error.code).toBe('INTERNAL_ERROR');
      expect(
        await repositories.articles.findByNormalizedUrl(normalizeUrl(article().url)),
      ).toBeNull();
      expect((await app.inject('/api/analyses')).json<HistoryResponse>().items).toEqual([]);
    } finally {
      await app.close();
    }
  });
});

describe('search recency window (SEARCH_MAX_AGE_DAYS)', () => {
  it('excludes articles older than the configured window from every source', async () => {
    const app = await buildApp({ searchMaxAgeDays: 2 });
    try {
      const startedAt = Date.now();
      const res = await app.inject('/api/search?limit=50');
      expect(res.statusCode).toBe(200);
      const { results } = res.json<SearchResponse>();
      expect(results.length).toBeGreaterThan(0);
      for (const r of results) {
        expect(startedAt - Date.parse(r.publishedAt!)).toBeLessThanOrEqual(2 * 86_400_000);
      }
      const titles = results.map((r) => r.title);
      expect(titles).toContain('Fishing quotas cut again amid stock concerns'); // 47h old
      expect(titles).not.toContain('Long read: how drought is reshaping farming in the valley'); // 52h

      // Keyword searches use the same window.
      const storm = (await app.inject('/api/search?q=storm')).json<SearchResponse>();
      expect(storm.results.map((r) => r.title)).toEqual([
        'Storm damages Port Ellis, delaying shipments for days',
      ]);

      // The default window (30 days) returns more.
      const wide = await buildApp();
      const all = (await wide.inject('/api/search?limit=50')).json<SearchResponse>();
      await wide.close();
      expect(all.results.length).toBeGreaterThan(results.length);
    } finally {
      await app.close();
    }
  });

  it('is read from the environment, default 30, validated to 1–365', () => {
    expect(loadConfig({}).SEARCH_MAX_AGE_DAYS).toBe(30);
    expect(loadConfig({ SEARCH_MAX_AGE_DAYS: '7' }).SEARCH_MAX_AGE_DAYS).toBe(7);
    expect(() => loadConfig({ SEARCH_MAX_AGE_DAYS: '0' })).toThrow(/SEARCH_MAX_AGE_DAYS/);
    expect(() => loadConfig({ SEARCH_MAX_AGE_DAYS: '366' })).toThrow(/SEARCH_MAX_AGE_DAYS/);
  });
});
