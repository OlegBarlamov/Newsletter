import type { AnalysisOutput, ArticleRef } from '@news-insight/shared';
import { describe, expect, it, vi } from 'vitest';
import { MOCK_LONGREAD_CHARS, MockExtractor } from '../../src/extraction/mockExtractor';
import { MockIngestService } from '../../src/ingest/mockIngestService';
import { normalizeUrl } from '../../src/lib/url';
import type { LlmClient, LlmInput } from '../../src/llm/types';
import { MockLlmClient } from '../../src/llm/mockLlmClient';
import { DefaultAnalysisService } from '../../src/services/defaultAnalysisService';
import { createFixtureSources } from '../../src/sources/fixture';
import { type NewsSource, SourceError } from '../../src/sources/types';
import { createTestRepositories } from '../helpers/repos';

const NOW = new Date('2026-11-29T12:00:30Z');

const article = (overrides: Partial<ArticleRef> = {}): ArticleRef => ({
  url: 'https://example.com/x/story',
  title: 'A story',
  sourceId: 'mock-wire',
  outlet: 'Outlet',
  publishedAt: NOW.toISOString(),
  snippet: 'First sentence. Second sentence.',
  ...overrides,
});

const VALID: AnalysisOutput = {
  tldr: 'Summary.',
  keyPoints: ['One', 'Two', 'Three'],
  sentiment: { label: 'neutral', score: 0, rationale: 'Plain reporting.' },
};

function fakeLlm(analyze: (i: LlmInput) => Promise<unknown>): LlmClient & { inputs: LlmInput[] } {
  const inputs: LlmInput[] = [];
  return {
    provider: 'fake',
    model: 'fake-1',
    inputs,
    analyze: async (input) => {
      inputs.push(input);
      return (await analyze(input)) as AnalysisOutput;
    },
  };
}

describe('DefaultAnalysisService', () => {
  it('caps the LLM input at maxInputChars, stores the capped text and marks it truncated', async () => {
    const repositories = await createTestRepositories();
    const llm = fakeLlm(async () => VALID);
    const service = new DefaultAnalysisService(repositories, new MockExtractor(), llm, {
      maxInputChars: 1_000,
      now: () => NOW,
    });
    const url = 'https://example.com/longread/x/story';
    const { analysis, cached } = await service.analyze(article({ url }));
    expect(cached).toBe(false);
    expect(analysis).toMatchObject({
      contentStatus: 'full',
      inputTruncated: true,
      llmProvider: 'fake',
      llmModel: 'fake-1',
      createdAt: NOW.toISOString(),
    });
    expect(llm.inputs[0]?.text).toHaveLength(1_000);
    expect(llm.inputs[0]?.contentStatus).toBe('full');
    const stored = await repositories.articles.findByNormalizedUrl(normalizeUrl(url));
    expect(stored?.contentText).toBe(llm.inputs[0]?.text);

    // The stored result is returned without calling the extractor or LLM again.
    expect(await service.analyze(article({ url }))).toEqual({ analysis, cached: true });
    expect(llm.inputs).toHaveLength(1);
  });

  it('does not truncate text within the cap', async () => {
    const repositories = await createTestRepositories();
    const service = new DefaultAnalysisService(
      repositories,
      new MockExtractor(),
      fakeLlm(async () => VALID),
      { maxInputChars: MOCK_LONGREAD_CHARS * 2 },
    );
    const { analysis } = await service.analyze(article({ url: 'https://example.com/longread/y' }));
    expect(analysis.inputTruncated).toBe(false);
  });

  it('turns invalid LLM output into 502 and stores nothing', async () => {
    const repositories = await createTestRepositories();
    const service = new DefaultAnalysisService(
      repositories,
      new MockExtractor(),
      fakeLlm(async () => ({ ...VALID, keyPoints: [] })),
      { maxInputChars: 24_000 },
    );
    await expect(service.analyze(article())).rejects.toMatchObject({
      statusCode: 502,
      code: 'LLM_INVALID_OUTPUT',
    });
    expect(await repositories.articles.findByNormalizedUrl(normalizeUrl(article().url))).toBeNull();
  });

  it('never sends the full text of a paywalled article', async () => {
    const repositories = await createTestRepositories();
    const llm = fakeLlm(async () => VALID);
    const service = new DefaultAnalysisService(repositories, new MockExtractor(), llm, {
      maxInputChars: 24_000,
    });
    const { analysis } = await service.analyze(
      article({ url: 'https://example.com/paywall/z', fullText: 'Secret body.' }),
    );
    expect(analysis.contentStatus).toBe('paywalled');
    expect(llm.inputs[0]?.text).toBe('First sentence. Second sentence.');
  });
});

describe('MockExtractor and MockLlmClient', () => {
  const extractor = new MockExtractor();

  it('derives the status from the article and URL path', async () => {
    expect(await extractor.extract(article())).toEqual({
      text: 'First sentence. Second sentence.',
      status: 'partial',
    });
    expect((await extractor.extract(article({ fullText: 'Full body.' }))).status).toBe('full');
    const long = await extractor.extract(article({ url: 'https://example.com/longread/a' }));
    expect(long.text.length).toBeGreaterThanOrEqual(MOCK_LONGREAD_CHARS);
    await expect(extractor.extract(article({ snippet: null }))).rejects.toMatchObject({
      statusCode: 422,
      code: 'NO_CONTENT',
    });
    await expect(
      extractor.extract(article({ url: 'https://example.com/paywall/a', snippet: '  ' })),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it.each([
    ['quota', 503, 'LLM_UNAVAILABLE'],
    ['timeout', 504, 'LLM_TIMEOUT'],
    ['invalid', 502, 'LLM_INVALID_OUTPUT'],
  ] as const)('/llm-%s/ makes the mock LLM fail with %i', async (scenario, statusCode, code) => {
    const content = await extractor.extract(
      article({ url: `https://example.com/llm-${scenario}/a` }),
    );
    await expect(
      new MockLlmClient(0).analyze({ title: 'T', text: content.text, contentStatus: 'partial' }),
    ).rejects.toMatchObject({ statusCode, code });
  });

  it('returns schema-valid, deterministic output', async () => {
    const llm = new MockLlmClient(0);
    const input = {
      title: 'Storm damage',
      text: 'Storm damage caused losses. Officials warn of delays.',
      contentStatus: 'partial' as const,
    };
    const a = await llm.analyze(input);
    expect(await llm.analyze(input)).toEqual(a);
    expect(a.keyPoints.length).toBeGreaterThanOrEqual(3);
    expect(a.sentiment.label).toBe('negative');
  });
});

describe('FixtureSource', () => {
  const [wire, , feed, gnews] = createFixtureSources({ now: () => NOW });
  const signal = new AbortController().signal;
  const latest = { text: '', maxAgeDays: 30, limit: 100 };

  it('anchors timestamps to the current minute', async () => {
    const items = await wire!.fetch(latest, { signal });
    expect(items[0]?.publishedAt).toBe('2026-11-29T11:54:00.000Z'); // 0.1h before 12:00
  });

  it('latest = feed + breaking; search = feed + archive', async () => {
    const items = await wire!.fetch(latest, { signal });
    expect(items).toHaveLength(wire!.initialArticles().length + 1);
    const rare = await wire!.fetch({ ...latest, text: 'RARE' }, { signal });
    expect(rare.map((a) => a.title)).toEqual([
      'Rare bird spotted in the wetlands for the first time in decades',
      'New clinic opens for children with rare diseases',
    ]);
  });

  it('fails deterministically', async () => {
    await expect(feed!.fetch(latest, { signal })).rejects.toBeInstanceOf(SourceError);
    await expect(feed!.fetch({ ...latest, text: 'ai fail' }, { signal })).rejects.toThrow(
      /simulated failure/,
    );
    await expect(gnews!.fetch({ ...latest, text: 'quota' }, { signal })).rejects.toThrow(
      'GNews daily limit reached',
    );
  });
});

describe('MockIngestService', () => {
  const source = (id: string, fetch: NewsSource['fetch']): NewsSource => ({
    id,
    name: id.toUpperCase(),
    type: 'test',
    capabilities: { search: false, latest: true },
    fetch: vi.fn(fetch),
  });

  async function setup() {
    let now = NOW;
    const repositories = await createTestRepositories();
    const sink = vi.fn((articles: ArticleRef[]) => articles.length);
    const ok = source('ok', async () => [article()]);
    const broken = source('broken', async () => {
      throw new Error('ECONNRESET at https://secret.example/?key=abc');
    });
    const onSourceError = vi.fn();
    const service = new MockIngestService(
      [ok, broken],
      [
        { id: 'ok', name: 'OK', enabled: true },
        { id: 'broken', name: 'BROKEN', enabled: true },
      ],
      repositories.sourceStatus,
      sink,
      {
        cooldownMin: 15,
        latencyMs: 0,
        timeoutMs: 1_000,
        limit: 10,
        maxAgeDays: 30,
        now: () => now,
        onSourceError,
      },
    );
    return {
      service,
      sink,
      ok,
      onSourceError,
      advance: (ms: number) => (now = new Date(now.getTime() + ms)),
    };
  }

  it('skips within the cooldown, fetches again after it or when forced', async () => {
    const { service, sink, ok, onSourceError, advance } = await setup();
    const first = await service.refresh();
    expect(first.sources).toEqual([
      { id: 'ok', status: 'ok', items: 1 },
      { id: 'broken', status: 'error', items: 0, error: 'BROKEN is unavailable right now' },
    ]);
    // Unexpected errors are reported for logging, but their message never reaches users.
    expect(onSourceError).toHaveBeenCalledWith('broken', expect.any(Error));
    expect(sink).toHaveBeenCalledWith([article()], NOW);

    advance(14 * 60_000);
    expect((await service.refresh()).sources.map((s) => s.status)).toEqual(['skipped', 'skipped']);
    expect((await service.refresh({ force: true })).sources.map((s) => s.status)).toEqual([
      'ok',
      'error',
    ]);
    advance(15 * 60_000);
    expect((await service.refresh()).sources.map((s) => s.status)).toEqual(['ok', 'error']);
    expect(ok.fetch).toHaveBeenCalledTimes(3);

    const status = await service.status();
    expect(status[1]).toMatchObject({
      id: 'broken',
      status: { lastStatus: 'error', lastError: 'BROKEN is unavailable right now' },
    });
  });
});
