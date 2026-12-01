import type { ArticleRef } from '@news-insight/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CachedNewsSource } from '../src/sources/cachedSource';
import type { SourceRequest } from '../src/sources/types';

const TTL = 60_000;

/** A fake source that counts calls and can be told to fail. */
function fakeSource() {
  const fake = {
    latestCalls: 0,
    searchCalls: 0,
    fail: false,
    id: 'fake',
    name: 'Fake',
    async latest(req: SourceRequest): Promise<ArticleRef[]> {
      fake.latestCalls++;
      if (fake.fail) throw new Error('down');
      const article: ArticleRef = {
        url: `https://example.com/${req.before ?? 'top'}`,
        title: 'Story',
        sourceId: 'fake',
        outlet: 'Example',
        publishedAt: null,
        snippet: null,
      };
      return [article];
    },
    async search(): Promise<ArticleRef[]> {
      fake.searchCalls++;
      return [];
    },
  };
  return fake;
}

describe('CachedNewsSource', () => {
  let time: number;
  let fake: ReturnType<typeof fakeSource>;
  let cached: CachedNewsSource;

  beforeEach(() => {
    time = 0;
    fake = fakeSource();
    cached = new CachedNewsSource(fake, TTL, () => time);
  });

  it('calls the source once for repeated latest within the TTL', async () => {
    const first = await cached.latest({ limit: 10 });
    time = TTL - 1;
    expect(await cached.latest({ limit: 10 })).toBe(first);
    expect(fake.latestCalls).toBe(1);
    expect(cached.id).toBe('fake');
  });

  it('caches each before value separately', async () => {
    await cached.latest({ limit: 10 });
    await cached.latest({ limit: 10, before: '2026-11-30T10:00:00Z' });
    await cached.latest({ limit: 10, before: '2026-11-30T10:00:00Z' });
    expect(fake.latestCalls).toBe(2);
  });

  it('calls the source again after the TTL', async () => {
    await cached.latest({ limit: 10 });
    time = TTL;
    await cached.latest({ limit: 10 });
    expect(fake.latestCalls).toBe(2);
  });

  it('never caches search', async () => {
    await cached.search('chips', { limit: 10 });
    await cached.search('chips', { limit: 10 });
    expect(fake.searchCalls).toBe(2);
  });

  it('does not cache errors', async () => {
    fake.fail = true;
    await expect(cached.latest({ limit: 10 })).rejects.toThrow('down');
    fake.fail = false;
    await cached.latest({ limit: 10 });
    expect(fake.latestCalls).toBe(2);
  });

  it('keeps at most 50 entries and evicts the oldest', async () => {
    for (let i = 0; i <= 50; i++) await cached.latest({ limit: 10, before: String(i) });
    expect(fake.latestCalls).toBe(51);
    await cached.latest({ limit: 10, before: '50' }); // newest: still cached
    expect(fake.latestCalls).toBe(51);
    await cached.latest({ limit: 10, before: '0' }); // oldest: evicted
    expect(fake.latestCalls).toBe(52);
  });
});
