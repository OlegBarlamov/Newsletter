import type {
  AnalyzeResponse,
  ErrorResponse,
  HistoryResponse,
  SearchResponse,
  SearchResult,
} from '@news-insight/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;

beforeEach(async () => {
  app = await buildApp({ config: loadConfig({ MOCK_LATENCY_MS: '0', DATABASE_URL: 'memory://' }) });
});
afterEach(() => app.close());

const get = (url: string) => app.inject({ method: 'GET', url });
/** `POST /api/analyses` with a search result as the client sends it (no `analysisId`). */
const analyze = ({ analysisId: _analysisId, ...request }: SearchResult) =>
  app.inject({ method: 'POST', url: '/api/analyses', payload: request });

async function topHeadlines(): Promise<SearchResult[]> {
  return (await get('/api/search')).json<SearchResponse>().results;
}
async function headline(pathPart: string): Promise<SearchResult> {
  const found = (await topHeadlines()).find((a) => a.url.includes(pathPart));
  if (!found) throw new Error(`No top headline with ${pathPart}`);
  return found;
}
/** A top headline with no mock scenario. */
const normalArticle = () => headline('/herald/solar-library');

describe('API smoke tests (mock mode)', () => {
  it('reports health and the configured source', async () => {
    expect((await get('/api/health')).json()).toEqual({
      status: 'ok',
      llm: { provider: 'mock', model: 'mock-lexicon-v1' },
      sources: ['mock'],
    });
  });

  it('returns the top headlines, newest first', async () => {
    const results = await topHeadlines();
    expect(results).toHaveLength(10);
    const times = results.map((a) => Date.parse(a.publishedAt!));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it('pages to older articles with nextBefore', async () => {
    const page1 = (await get('/api/search')).json<SearchResponse>();
    expect(page1.nextBefore).toBe(page1.results.at(-1)!.publishedAt);

    const res = await get(`/api/search?before=${encodeURIComponent(page1.nextBefore!)}`);
    const page2 = res.json<SearchResponse>();
    expect(page2.results.length).toBeGreaterThan(0);
    expect(page2.results.length).toBeLessThan(10);
    expect(page2.nextBefore).toBeNull();
    for (const a of page2.results) expect(a.publishedAt! < page1.nextBefore!).toBe(true);

    expect((await get('/api/search?before=yesterday')).statusCode).toBe(400);
  });

  it('searches titles and snippets case-insensitively', async () => {
    const { results } = (await get('/api/search?q=SOLAR')).json<SearchResponse>();
    expect(results.length).toBeGreaterThan(1);
    for (const a of results) expect(`${a.title} ${a.snippet}`.toLowerCase()).toContain('solar');
  });

  it('turns a source failure into 503 SOURCE_UNAVAILABLE', async () => {
    const res = await get('/api/search?q=fail');
    expect(res.statusCode).toBe(503);
    expect(res.json<ErrorResponse>().error).toEqual({
      code: 'SOURCE_UNAVAILABLE',
      message: 'Mock News is unavailable (simulated failure)',
    });
  });

  it('analyzes an article, then returns the stored result', async () => {
    const article = await normalArticle();
    const first = await analyze(article);
    expect(first.statusCode).toBe(200);
    const { analysis, cached } = first.json<AnalyzeResponse>();
    expect(cached).toBe(false);
    expect(analysis.contentStatus).toBe('full');
    expect(analysis.article.url).toBe(article.url);
    expect(analysis.result?.keyPoints.length).toBeGreaterThanOrEqual(3);
    expect(analysis.result?.llmProvider).toBe('mock');

    const again = (await analyze(article)).json<AnalyzeResponse>();
    expect(again).toEqual({ analysis, cached: true });
  });

  it('stores a /paywall/ article as paywalled without calling the LLM', async () => {
    const res = await analyze(await headline('/paywall/'));
    expect(res.statusCode).toBe(200);
    const { analysis } = res.json<AnalyzeResponse>();
    expect(analysis.contentStatus).toBe('paywalled');
    expect(analysis.result).toBeNull();
  });

  it('stores an unreadable article as failed, and tries it again on the next analyze', async () => {
    const article = (await topHeadlines()).find((a) => a.snippet === null)!;
    const first = (await analyze(article)).json<AnalyzeResponse>();
    expect(first.analysis).toMatchObject({ contentStatus: 'failed', result: null });
    expect(first.cached).toBe(false);

    // No result yet, so it is not cached: the same record is tried again (and still fails here).
    const again = (await analyze(article)).json<AnalyzeResponse>();
    expect(again.cached).toBe(false);
    expect(again.analysis.id).toBe(first.analysis.id);
    expect((await get('/api/analyses')).json<HistoryResponse>().items).toHaveLength(1);
  });

  it('signs search results and rejects an analyze request that was changed or is unsigned', async () => {
    const article = await normalArticle();
    expect(article.signature).toMatch(/^[\w-]{43}$/);

    const changed = await analyze({ ...article, title: 'Something else' });
    expect(changed.statusCode).toBe(400);
    expect(changed.json<ErrorResponse>().error.code).toBe('INVALID_SIGNATURE');

    const { signature: _signature, ...unsigned } = article;
    const res = await app.inject({ method: 'POST', url: '/api/analyses', payload: unsigned });
    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorResponse>().error.code).toBe('VALIDATION_ERROR');
    expect((await get('/api/analyses')).json<HistoryResponse>().items).toEqual([]);
  });

  it('requires ARTICLE_SIGNING_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production', DATABASE_URL: 'memory://' })).toThrow(
      /ARTICLE_SIGNING_SECRET is required/,
    );
    expect(() => loadConfig({ ARTICLE_SIGNING_SECRET: 'too-short' })).toThrow(/at least 32/);
  });

  it('fails with 503 LLM_UNAVAILABLE for an /llm-error/ article and stores nothing', async () => {
    const res = await analyze(await headline('/llm-error/'));
    expect(res.statusCode).toBe(503);
    expect(res.json<ErrorResponse>().error.code).toBe('LLM_UNAVAILABLE');
    expect((await get('/api/analyses')).json<HistoryResponse>().items).toEqual([]);
  });

  it('lists history newest first with filters and offset paging', async () => {
    const solar = await normalArticle();
    const paywalled = await headline('/paywall/');
    await analyze(solar);
    await analyze(paywalled);

    const all = (await get('/api/analyses')).json<HistoryResponse>();
    expect(all.items.map((a) => a.article.url)).toEqual([paywalled.url, solar.url]);
    expect(all.nextOffset).toBeNull();

    const byText = (await get('/api/analyses?q=LIBRARY')).json<HistoryResponse>();
    expect(byText.items.map((a) => a.article.url)).toEqual([solar.url]);
    const bySentiment = (await get('/api/analyses?sentiment=positive')).json<HistoryResponse>();
    expect(bySentiment.items.map((a) => a.article.url)).toEqual([solar.url]);

    const page1 = (await get('/api/analyses?limit=1')).json<HistoryResponse>();
    expect(page1).toEqual({ items: [all.items[0]], nextOffset: 1 });
    const page2 = (await get('/api/analyses?limit=1&offset=1')).json<HistoryResponse>();
    expect(page2).toEqual({ items: [all.items[1]], nextOffset: null });
  });

  it('returns an analysis by id, or 404', async () => {
    const { analysis } = (await analyze(await normalArticle())).json<AnalyzeResponse>();
    expect((await get(`/api/analyses/${analysis.id}`)).json()).toEqual(analysis);
    const missing = await get('/api/analyses/nope');
    expect(missing.statusCode).toBe(404);
    expect(missing.json<ErrorResponse>().error.code).toBe('NOT_FOUND');
  });

  it('flags analyzed articles in search results', async () => {
    const article = await normalArticle();
    await analyze(await headline('/paywall/')); // stored without a result: not flagged
    const { analysis } = (await analyze(article)).json<AnalyzeResponse>();
    const results = await topHeadlines();
    expect(results.find((a) => a.url === article.url)?.analysisId).toBe(analysis.id);
    expect(results.filter((a) => a.analysisId)).toHaveLength(1);
  });
});
