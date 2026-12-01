import { describe, expect, it } from 'vitest';
import { parseSourcesConfig, type RssSourceConfig } from '../../src/sources/config';
import { parseFeed } from '../../src/sources/rss/parseFeed';
import { createRssSource, searchFeedUrls } from '../../src/sources/rss/rssSource';
import { fixture, stubFetch, xmlResponse } from './helpers';

const signal = new AbortController().signal;
const query = (text: string) => ({ text, maxAgeDays: 30, limit: 50 });

function rssConfig(raw: Record<string, unknown>): RssSourceConfig {
  const { sources } = parseSourcesConfig({ sources: [{ type: 'rss', enabled: true, ...raw }] }, {});
  return sources[0] as RssSourceConfig;
}

const bingConfig = rssConfig({
  id: 'bing',
  name: 'Bing News',
  urlTemplate: 'https://www.bing.com/news/search?q={query}&format=rss&mkt=en-US',
  linkParam: 'url',
  pageParam: 'first',
  maxPages: 3,
});

describe('parseFeed (RSS 2.0)', () => {
  const items = parseFeed(fixture('bing.xml'), {
    sourceId: 'bing',
    fallbackOutlet: 'Bing News',
    linkParam: 'url',
  });

  it('unwraps Bing apiclick links to the publisher URL', () => {
    expect(items[0]!.url).toBe('https://www.example-news.com/tech/openai-model?id=42');
    expect(items[1]!.url).toBe('https://wire.example.org/story/7');
    expect(items[2]!.url).toBe('https://direct.example.net/a'); // not wrapped: kept as-is
  });

  it('strips HTML and decodes entities in titles and descriptions', () => {
    expect(items[0]!.title).toBe('OpenAI’s new model & the chip race');
    expect(items[0]!.snippet).toBe('OpenAI unveiled a model on Monday … more');
    expect(items[1]!.title).toBe('Regulators eye OpenAI deal'); // CDATA with tags
  });

  it('parses dates to ISO and uses null for missing or invalid dates', () => {
    expect(items[0]!.publishedAt).toBe('2026-11-28T12:46:00.000Z');
    expect(items[1]!.publishedAt).toBeNull();
    expect(items[2]!.publishedAt).toBeNull();
  });

  it('takes the outlet from <source> (incl. Bing News:Source), else the fallback', () => {
    expect(items[0]!.outlet).toBe('The Example Times');
    expect(items[1]!.outlet).toBe('Example Wire');
    expect(items[2]!.outlet).toBe('Bing News');
    expect(items[0]!.sourceId).toBe('bing');
  });

  it('skips items without a title or an http(s) link', () => {
    expect(items).toHaveLength(3);
  });

  it('reads <source url> and dc:date from plain RSS', () => {
    const [storm, election] = parseFeed(fixture('static.xml'), {
      sourceId: 'x',
      fallbackOutlet: 'Example World',
    });
    expect(storm).toMatchObject({
      title: 'Storm hits the coast',
      snippet: 'A powerful storm made landfall overnight.',
      outlet: 'Example World',
      publishedAt: '2026-11-29T18:18:29.000Z',
    });
    expect(election).toMatchObject({
      outlet: 'Partner Gazette',
      publishedAt: '2026-11-28T09:00:00.000Z',
    });
  });

  it('rejects documents that are not feeds', () => {
    expect(() =>
      parseFeed('<html><body>hi</body></html>', { sourceId: 'x', fallbackOutlet: 'X' }),
    ).toThrow('not an RSS or Atom feed');
  });
});

describe('parseFeed (Atom)', () => {
  it('maps entries, preferring the alternate link and published date', () => {
    const [v2, v1] = parseFeed(fixture('atom.xml'), { sourceId: 'blog', fallbackOutlet: 'Blog' });
    expect(v2).toEqual({
      url: 'https://blog.example.com/posts/v2',
      title: 'Release <v2> is out',
      sourceId: 'blog',
      outlet: 'Blog',
      publishedAt: '2026-11-29T08:30:00.000Z',
      snippet: 'Version 2 brings speed.',
    });
    expect(v1).toMatchObject({
      url: 'https://blog.example.com/posts/v1',
      publishedAt: '2026-11-20T10:00:00.000Z',
      snippet: 'Body text here',
      outlet: 'Upstream Blog',
    });
  });
});

describe('RSS search feed (urlTemplate)', () => {
  it('URL-encodes the query and builds one URL per page offset', () => {
    expect(searchFeedUrls(bingConfig, 'open ai & co')).toEqual([
      'https://www.bing.com/news/search?q=open%20ai%20%26%20co&format=rss&mkt=en-US&first=1',
      'https://www.bing.com/news/search?q=open%20ai%20%26%20co&format=rss&mkt=en-US&first=11',
      'https://www.bing.com/news/search?q=open%20ai%20%26%20co&format=rss&mkt=en-US&first=21',
    ]);
  });

  it('fetches every page, unwraps links and supports search only', async () => {
    const { fetch, calls } = stubFetch(() => xmlResponse(fixture('bing.xml')));
    const source = createRssSource(bingConfig, { fetch });
    expect(source.capabilities).toEqual({ search: true, latest: false });

    const items = await source.fetch(query('openai'), { signal });
    expect(calls).toHaveLength(3);
    expect(items.map((i) => i.url)).toContain(
      'https://www.example-news.com/tech/openai-model?id=42',
    );
  });

  it('returns nothing (and fetches nothing) for an empty query', async () => {
    const { fetch, calls } = stubFetch(() => xmlResponse(fixture('bing.xml')));
    expect(await createRssSource(bingConfig, { fetch }).fetch(query('  '), { signal })).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('tolerates a failing later page but fails when every page fails', async () => {
    const partial = stubFetch((url) =>
      url.endsWith('first=1') ? xmlResponse(fixture('bing.xml')) : xmlResponse('', 503),
    );
    const items = await createRssSource(bingConfig, partial).fetch(query('openai'), { signal });
    expect(items).toHaveLength(3);

    const down = stubFetch(() => xmlResponse('', 503));
    await expect(
      createRssSource(bingConfig, down).fetch(query('openai'), { signal }),
    ).rejects.toThrow('HTTP 503 from www.bing.com');
  });
});

describe('RSS static feeds', () => {
  const config = rssConfig({
    id: 'world',
    name: 'Example World',
    feeds: ['https://feeds.example.com/world/rss.xml'],
  });
  const { fetch } = stubFetch(() => xmlResponse(fixture('static.xml')));
  const source = createRssSource(config, { fetch });

  it('supports the latest feed and returns every item newest first', async () => {
    expect(source.capabilities).toEqual({ search: true, latest: true });
    const items = await source.fetch(query(''), { signal });
    expect(items.map((i) => i.title)).toEqual([
      'Storm hits the coast',
      'Election results announced',
      'Tech giant reports profits',
    ]);
  });

  it('filters locally: all terms, case-insensitive, over title + snippet', async () => {
    const storm = await source.fetch(query('STORM'), { signal });
    expect(storm.map((i) => i.title)).toEqual([
      'Storm hits the coast',
      'Tech giant reports profits',
    ]);

    const both = await source.fetch(query('storm profits'), { signal });
    expect(both.map((i) => i.title)).toEqual(['Tech giant reports profits']);

    expect(await source.fetch(query('nothing-matches'), { signal })).toEqual([]);
  });

  it('respects the limit', async () => {
    expect(await source.fetch({ ...query(''), limit: 1 }, { signal })).toHaveLength(1);
  });
});
