import {
  type AnalyzeResponse,
  type ArticleRef,
  type ErrorResponse,
  type HistoryResponse,
  RefreshResponseSchema,
  type SearchResponse,
  SourcesResponseSchema,
} from '@news-insight/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app';
import { loadConfig } from '../../src/config';
import { createTestRepositories } from '../helpers/repos';

type App = Awaited<ReturnType<typeof buildApp>>;

/** The fixture URL of each mock scenario (README "Mock scenarios"). */
const SCENARIO_URLS = {
  full: 'https://example.com/ledger/contoso-ai-chip-results',
  partial: 'https://example.com/northwind-herald/city-opens-solar-library',
  paywall: 'https://example.com/paywall/northwind-herald/central-bank-rates',
  longread: 'https://example.com/longread/northwind-herald/drought-farming',
  noSnippet: 'https://example.com/northwind-herald/underdogs-win-final',
  llmQuota: 'https://example.com/llm-quota/northwind-herald/council-budget',
  llmTimeout: 'https://example.com/llm-timeout/tech-review/ai-assistant-launch',
  llmInvalid: 'https://example.com/llm-invalid/ledger/retail-sales-holiday',
} as const;

const search = async (app: App, url: string) => {
  const res = await app.inject(url);
  expect(res.statusCode).toBe(200);
  return res.json<SearchResponse>();
};

/** Every page of a search, following `nextCursor`. */
async function searchAll(app: App, base: string) {
  const pages: SearchResponse[] = [];
  let cursor: string | null = null;
  do {
    const sep = base.includes('?') ? '&' : '?';
    pages.push(await search(app, cursor ? `${base}${sep}cursor=${cursor}` : base));
    cursor = pages.at(-1)!.nextCursor;
  } while (cursor);
  return pages;
}

describe('mock mode: Top stories and search scenarios', () => {
  let app: App;
  beforeEach(async () => {
    app = await buildApp({ mockLatencyMs: 0 });
  });
  afterEach(async () => {
    await app.close();
  });

  it('Top stories hold about 40 fixture articles from 3 outlets, every URL scenario on page 1', async () => {
    const all = await search(app, '/api/search?limit=50');
    expect(all.results.length).toBe(42);
    expect(new Set(all.results.map((r) => r.outlet)).size).toBe(3);
    expect(new Set(all.results.map((r) => r.sourceId))).toEqual(
      new Set(['mock-wire', 'mock-fulltext', 'mock-feed']),
    );
    const first = await search(app, '/api/search');
    expect(first.results.map((r) => r.url).sort()).toEqual(
      expect.arrayContaining(Object.values(SCENARIO_URLS).sort()),
    );
    expect(first.warnings).toEqual([]);
  });

  it('ai: more than one page, Load more through the cursor', async () => {
    const pages = await searchAll(app, '/api/search?q=ai');
    expect(pages.length).toBeGreaterThan(1);
    const results = pages.flatMap((p) => p.results);
    for (const r of results) expect(`${r.title} ${r.snippet}`.toLowerCase()).toContain('ai');
    expect(new Set(results.map((r) => r.url)).size).toBe(results.length);
    expect(pages.flatMap((p) => p.warnings)).toEqual([]);
  });

  it('fail: a source warning; the other sources still answer', async () => {
    const first = await search(app, '/api/search?q=fail&limit=2');
    expect(first.warnings).toEqual([
      { sourceId: 'mock-feed', message: 'Mock RSS Feed timed out after 8s (simulated failure)' },
    ]);
    expect(first.nextCursor).not.toBeNull();
    const pages = await searchAll(app, '/api/search?q=fail&limit=2');
    expect(pages.flatMap((p) => p.results.map((r) => r.title))).toEqual([
      'Trade talks fail to break deadlock over farm tariffs',
      'Satellite lost after launch failure over the Atlantic',
      'National team coach resigns after cup exit',
      'Server failure grounds flights for three hours', // from the live fetch
    ]);
  });

  it('quota: the "GNews daily limit reached" warning', async () => {
    const body = await search(app, '/api/search?q=quota');
    expect(body.warnings).toEqual([
      { sourceId: 'mock-gnews', message: 'GNews daily limit reached' },
    ]);
    expect(body.results.map((r) => r.title)).toEqual([
      'Fishing quotas cut again amid stock concerns',
      'Milk quota scheme scrapped after decade-long trial',
    ]);
  });

  it('rare: few stored matches, then a live fetch adds fixture articles (stored for later)', async () => {
    const before = await search(app, '/api/search?limit=50');
    const rare = await searchAll(app, '/api/search?q=rare&limit=3');
    const titles = rare.flatMap((p) => p.results.map((r) => r.title));
    expect(titles).toHaveLength(7); // 3 stored + 4 from the live fetch
    expect(titles).toContain('Rare medieval coin sells for a record price at auction');
    expect(rare.flatMap((p) => p.warnings)).toEqual([]);

    // The fetched articles are now stored: the same search finds them, and so do Top stories.
    const again = await search(app, '/api/search?q=rare&limit=50');
    expect(again.results.map((r) => r.title)).toEqual(titles);
    const after = await search(app, '/api/search?limit=50');
    expect(after.results.length).toBe(before.results.length + 4);
  });

  it('no live fetch when SEARCH_MIN_RESULTS is 0', async () => {
    const strict = await buildApp({
      mockLatencyMs: 0,
      config: loadConfig({ SEARCH_MIN_RESULTS: '0' }),
    });
    try {
      const rare = await search(strict, '/api/search?q=rare&limit=50');
      expect(rare.results).toHaveLength(3);
      const quota = await search(strict, '/api/search?q=quota');
      expect(quota.warnings).toEqual([]);
    } finally {
      await strict.close();
    }
  });
});

describe('mock mode: analysis scenarios', () => {
  let app: App;
  let byUrl: Map<string, ArticleRef>;
  beforeEach(async () => {
    app = await buildApp({ mockLatencyMs: 0 });
    const { results } = await search(app, '/api/search?limit=50');
    byUrl = new Map(results.map((r) => [r.url, r]));
  });
  afterEach(async () => {
    await app.close();
  });

  const analyze = (url: string) =>
    app.inject({ method: 'POST', url: '/api/analyses', payload: byUrl.get(url)! });

  it.each([
    ['full', SCENARIO_URLS.full, 'full', false],
    ['partial', SCENARIO_URLS.partial, 'partial', false],
    ['paywall', SCENARIO_URLS.paywall, 'paywalled', false],
    ['longread', SCENARIO_URLS.longread, 'full', true],
  ] as const)('%s → %s, truncated=%s', async (_name, url, contentStatus, inputTruncated) => {
    const res = await analyze(url);
    expect(res.statusCode).toBe(200);
    const { analysis, cached } = res.json<AnalyzeResponse>();
    expect(cached).toBe(false);
    expect(analysis).toMatchObject({ contentStatus, inputTruncated, llmProvider: 'mock' });
    expect(analysis.article.url).toBe(url);

    const again = (await analyze(url)).json<AnalyzeResponse>();
    expect(again).toEqual({ analysis, cached: true });
  });

  it.each([
    ['no snippet', SCENARIO_URLS.noSnippet, 422, 'NO_CONTENT'],
    ['/llm-quota/', SCENARIO_URLS.llmQuota, 503, 'LLM_UNAVAILABLE'],
    ['/llm-timeout/', SCENARIO_URLS.llmTimeout, 504, 'LLM_TIMEOUT'],
    ['/llm-invalid/', SCENARIO_URLS.llmInvalid, 502, 'LLM_INVALID_OUTPUT'],
  ] as const)('%s → %i %s, nothing stored, same on retry', async (_name, url, status, code) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await analyze(url);
      expect(res.statusCode).toBe(status);
      expect(res.json<ErrorResponse>().error).toEqual({ code, message: expect.any(String) });
    }
    expect((await app.inject('/api/analyses')).json<HistoryResponse>().items).toEqual([]);
  });

  it('the mock analysis is deterministic', async () => {
    const one = await buildApp({ mockLatencyMs: 0 });
    const two = await buildApp({ mockLatencyMs: 0 });
    try {
      const payload = byUrl.get(SCENARIO_URLS.full)!;
      const [a, b] = await Promise.all(
        [one, two].map(async (x) =>
          (
            await x.inject({ method: 'POST', url: '/api/analyses', payload })
          ).json<AnalyzeResponse>(),
        ),
      );
      const strip = ({ analysis: { id: _id, createdAt: _at, ...rest } }: AnalyzeResponse) => rest;
      expect(strip(a!)).toEqual(strip(b!));
      expect(a!.analysis.sentiment.label).toBe('mixed'); // record + growth vs layoffs + cuts
    } finally {
      await one.close();
      await two.close();
    }
  });
});

describe('mock mode: feed refresh and cron', () => {
  let app: App;
  beforeEach(async () => {
    app = await buildApp({ mockLatencyMs: 0 });
  });
  afterEach(async () => {
    await app.close();
  });

  const refresh = async () => {
    const res = await app.inject({ method: 'POST', url: '/api/feed/refresh' });
    expect(res.statusCode).toBe(200);
    return RefreshResponseSchema.parse(res.json());
  };

  it('refreshes per source (one always fails), then skips within the cooldown', async () => {
    const before = await search(app, '/api/search?limit=50');

    const first = await refresh();
    expect(first.sources).toEqual([
      { id: 'mock-wire', status: 'ok', items: 19 },
      { id: 'mock-fulltext', status: 'ok', items: 14 },
      {
        id: 'mock-feed',
        status: 'error',
        items: 0,
        error: 'Mock RSS Feed timed out after 8s (simulated failure)',
      },
      { id: 'mock-gnews', status: 'ok', items: 1 },
    ]);

    // The three "breaking" fixtures are new and lead Top stories.
    const after = await search(app, '/api/search?limit=50');
    expect(after.results.length).toBe(before.results.length + 3);
    expect(after.results.slice(0, 3).map((r) => r.title)).toEqual([
      'Power restored to 20,000 homes after overnight outage',
      'Fabrikam and Tailspin agree merger terms',
      'New export rules for advanced chips take effect',
    ]);

    const { sources } = SourcesResponseSchema.parse((await app.inject('/api/sources')).json());
    const status = Object.fromEntries(sources.map((s) => [s.id, s.status]));
    expect(status['mock-wire']).toMatchObject({ lastStatus: 'ok', lastItems: 19, lastError: null });
    expect(status['mock-feed']).toMatchObject({
      lastStatus: 'error',
      lastItems: 0,
      lastError: 'Mock RSS Feed timed out after 8s (simulated failure)',
    });
    // Every source was attempted, the failing one included, so the cooldown covers all of them.
    for (const s of sources) {
      expect(Date.parse(s.status.lastFetchedAt!)).toBeGreaterThan(Date.now() - 60_000);
    }

    const second = await refresh();
    expect(second.sources).toEqual([
      { id: 'mock-wire', status: 'skipped', items: 0 },
      { id: 'mock-fulltext', status: 'skipped', items: 0 },
      { id: 'mock-feed', status: 'skipped', items: 0 },
      { id: 'mock-gnews', status: 'skipped', items: 0 },
    ]);
    // Skipping leaves the stored status as it was.
    const later = SourcesResponseSchema.parse((await app.inject('/api/sources')).json());
    expect(later.sources).toEqual(sources);
  });

  it('REFRESH_COOLDOWN_MIN=0 never skips', async () => {
    const eager = await buildApp({
      mockLatencyMs: 0,
      config: loadConfig({ REFRESH_COOLDOWN_MIN: '0' }),
    });
    try {
      for (let i = 0; i < 2; i++) {
        const res = await eager.inject({ method: 'POST', url: '/api/feed/refresh' });
        const body = RefreshResponseSchema.parse(res.json());
        expect(body.sources.map((s) => s.status)).toEqual(['ok', 'ok', 'error', 'ok']);
      }
    } finally {
      await eager.close();
    }
  });

  it('GET /api/cron/refresh is 401 without a valid Bearer token, and always when unset', async () => {
    const withSecret = await buildApp({
      mockLatencyMs: 0,
      repositories: await createTestRepositories(),
      config: loadConfig({ CRON_SECRET: 'test-cron-secret' }),
    });
    try {
      for (const headers of [
        {},
        { authorization: 'Bearer wrong' },
        { authorization: 'test-cron-secret' },
        { authorization: 'Bearer test-cron-secret ' },
        { authorization: 'Basic test-cron-secret' },
      ]) {
        const res = await withSecret.inject({ url: '/api/cron/refresh', headers });
        expect(res.statusCode).toBe(401);
        expect(res.json<ErrorResponse>().error.code).toBe('UNAUTHORIZED');
      }
      const ok = await withSecret.inject({
        url: '/api/cron/refresh',
        headers: { authorization: 'Bearer test-cron-secret' },
      });
      expect(ok.statusCode).toBe(200);
      expect(RefreshResponseSchema.parse(ok.json()).sources).toHaveLength(4);
    } finally {
      await withSecret.close();
    }

    // CRON_SECRET unset (the default): nothing gets in.
    for (const authorization of [undefined, 'Bearer ', 'Bearer undefined', 'Bearer']) {
      const res = await app.inject({
        url: '/api/cron/refresh',
        headers: authorization === undefined ? {} : { authorization },
      });
      expect(res.statusCode).toBe(401);
    }
  });
});
