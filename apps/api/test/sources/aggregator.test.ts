import type { ArticleRef } from '@news-insight/shared';
import { describe, expect, it, vi } from 'vitest';
import { SourceAggregator } from '../../src/sources/aggregator';
import type { SearchSettings } from '../../src/sources/config';
import type { SourceRegistry } from '../../src/sources/registry';
import { type NewsSource, type SourceQuery, SourceError } from '../../src/sources/types';

const NOW = new Date('2026-11-29T12:00:00Z');
const settings: SearchSettings = {
  perSourceTimeoutMs: 50,
  maxResultsPerSource: 50,
  maxMergedResults: 150,
};
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

function article(overrides: Partial<ArticleRef> & { url: string }): ArticleRef {
  return {
    title: overrides.url,
    sourceId: 'src',
    outlet: 'Outlet',
    publishedAt: hoursAgo(1),
    snippet: null,
    ...overrides,
  };
}

function source(
  id: string,
  capabilities: NewsSource['capabilities'],
  impl: (q: SourceQuery, signal: AbortSignal) => Promise<ArticleRef[]>,
): NewsSource {
  return {
    id,
    name: id.toUpperCase(),
    type: 'test',
    capabilities,
    fetch: vi.fn((q, ctx) => impl(q, ctx.signal)),
  };
}

function aggregator(sources: NewsSource[], overrides: Partial<SearchSettings> = {}) {
  const registry: SourceRegistry = {
    sources,
    summaries: sources.map((s) => ({ id: s.id, name: s.name, enabled: true })),
  };
  return new SourceAggregator(registry, { ...settings, ...overrides }, { now: () => NOW });
}

const both = { search: true, latest: true };
const searchOnly = { search: true, latest: false };
const latestOnly = { search: false, latest: true };

describe('SourceAggregator', () => {
  it('routes empty queries to latest-capable sources and keyword queries to search-capable ones', async () => {
    const bing = source('bing', searchOnly, async () => [
      article({ url: 'https://a.example/bing' }),
    ]);
    const feed = source('feed', latestOnly, async () => [
      article({ url: 'https://a.example/feed' }),
    ]);
    const guardian = source('guardian', both, async () => [
      article({ url: 'https://a.example/g' }),
    ]);
    const agg = aggregator([bing, feed, guardian]);

    const latest = await agg.search({ q: '  ', maxAgeDays: 30 });
    expect(latest.results.map((r) => r.url).sort()).toEqual([
      'https://a.example/feed',
      'https://a.example/g',
    ]);
    expect(bing.fetch).not.toHaveBeenCalled();

    const found = await agg.search({ q: 'ai', maxAgeDays: 30 });
    expect(found.results.map((r) => r.url).sort()).toEqual([
      'https://a.example/bing',
      'https://a.example/g',
    ]);
    expect(guardian.fetch).toHaveBeenLastCalledWith(
      { text: 'ai', maxAgeDays: 30, limit: 50 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('dedupes by normalized URL, preferring full text, then the longer snippet', async () => {
    const a = source('a', both, async () => [
      article({
        url: 'https://News.example/story/?utm_source=x#top',
        snippet: 'a much longer snippet here',
      }),
      article({ url: 'https://news.example/other', snippet: 'short' }),
    ]);
    const b = source('b', both, async () => [
      article({
        url: 'https://news.example/story',
        snippet: 'short',
        fullText: 'Full body',
        sourceId: 'b',
      }),
      article({ url: 'https://news.example/other/', snippet: 'longer snippet', sourceId: 'b' }),
    ]);
    const { results } = await aggregator([a, b]).search({ q: 'x', maxAgeDays: 30 });
    expect(results).toHaveLength(2);
    expect(results.find((r) => r.url.includes('story'))?.fullText).toBe('Full body');
    expect(results.find((r) => r.url.includes('other'))?.snippet).toBe('longer snippet');
  });

  it('drops items outside the window, sorts newest first, keeps null dates last, caps the list', async () => {
    const s = source('s', both, async () => [
      article({ url: 'https://n.example/undated', publishedAt: null }),
      article({ url: 'https://n.example/old', publishedAt: hoursAgo(24 * 8) }),
      article({ url: 'https://n.example/mid', publishedAt: hoursAgo(5) }),
      article({ url: 'https://n.example/new', publishedAt: hoursAgo(1) }),
    ]);
    const { results } = await aggregator([s]).search({ q: '', maxAgeDays: 7 });
    expect(results.map((r) => r.url)).toEqual([
      'https://n.example/new',
      'https://n.example/mid',
      'https://n.example/undated',
    ]);

    const capped = await aggregator([s], { maxMergedResults: 2 }).search({ q: '', maxAgeDays: 7 });
    expect(capped.results.map((r) => r.url)).toEqual([
      'https://n.example/new',
      'https://n.example/mid',
    ]);
  });

  it('turns a timeout into a warning, aborts the slow source and keeps the other results', async () => {
    let abortedWith: unknown;
    const slow = source('slow', both, (_q, signal) => {
      signal.addEventListener('abort', () => (abortedWith = signal.reason));
      return new Promise(() => {}); // never settles, even when aborted
    });
    const fast = source('fast', both, async () => [article({ url: 'https://f.example/1' })]);
    const outcome = await aggregator([slow, fast]).search({ q: 'x', maxAgeDays: 30 });
    expect(outcome.results.map((r) => r.url)).toEqual(['https://f.example/1']);
    expect(outcome.warnings).toEqual([{ sourceId: 'slow', message: 'SLOW timed out after 0.05s' }]);
    expect(abortedWith).toBeInstanceOf(SourceError);
  });

  it('turns failures into friendly warnings while other sources succeed', async () => {
    const onUnexpectedError = vi.fn();
    const known = source('known', both, async () => {
      throw new SourceError('Guardian API key invalid');
    });
    const crash = source('crash', both, async () => {
      throw new TypeError('cannot read properties of undefined');
    });
    const ok = source('ok', both, async () => [article({ url: 'https://ok.example/1' })]);
    const registry: SourceRegistry = { sources: [known, crash, ok], summaries: [] };
    const agg = new SourceAggregator(registry, settings, { now: () => NOW, onUnexpectedError });

    const outcome = await agg.search({ q: 'x', maxAgeDays: 30 });
    expect(outcome.results).toHaveLength(1);
    expect(outcome.warnings).toEqual([
      { sourceId: 'known', message: 'KNOWN: Guardian API key invalid' },
      { sourceId: 'crash', message: 'CRASH is unavailable right now' },
    ]);
    expect(onUnexpectedError).toHaveBeenCalledWith('crash', expect.any(TypeError));
  });

  it('warns when no source can serve the request, and drops items that break the schema', async () => {
    const bad = source('bad', latestOnly, async () => [
      article({ url: 'ftp://bad.example/x' }),
      article({ url: 'https://good.example/x' }),
    ]);
    const agg = aggregator([bad]);
    expect((await agg.search({ q: 'ai', maxAgeDays: 30 })).warnings).toEqual([
      { message: 'No search-capable news source is enabled.' },
    ]);
    expect((await agg.search({ q: '', maxAgeDays: 30 })).results.map((r) => r.url)).toEqual([
      'https://good.example/x',
    ]);
  });

  it('lists sources from the registry', () => {
    const registry: SourceRegistry = {
      sources: [],
      summaries: [{ id: 'g', name: 'G', enabled: false }],
    };
    expect(new SourceAggregator(registry, settings).listSources()).toEqual(registry.summaries);
  });
});
