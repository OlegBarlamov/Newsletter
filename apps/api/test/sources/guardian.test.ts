import { describe, expect, it } from 'vitest';
import { type GuardianSourceConfig, parseSourcesConfig } from '../../src/sources/config';
import { createGuardianSource } from '../../src/sources/guardian/guardianSource';
import { fixture, jsonResponse, stubFetch } from './helpers';

const signal = new AbortController().signal;
const env = { GUARDIAN_API_KEY: 'test-key' };
const now = () => new Date('2026-11-29T12:00:00Z');

const config = parseSourcesConfig(
  {
    sources: [
      { id: 'guardian', type: 'guardian', name: 'The Guardian', apiKeyEnv: 'GUARDIAN_API_KEY' },
    ],
  },
  env,
).sources[0] as GuardianSourceConfig;

describe('Guardian source', () => {
  it('maps results: webUrl/webTitle/date, stripped trailText snippet, bodyText as fullText', async () => {
    const { fetch } = stubFetch(() => jsonResponse(fixture('guardian.json')));
    const source = createGuardianSource(config, { fetch, env, now });
    expect(source.capabilities).toEqual({ search: true, latest: true });

    const [first, second] = await source.fetch(
      { text: 'openai', maxAgeDays: 7, limit: 50 },
      { signal },
    );
    expect(first).toEqual({
      url: 'https://www.theguardian.com/technology/2026/nov/29/openai-model',
      title: 'OpenAI launches a new model',
      sourceId: 'guardian',
      outlet: 'The Guardian',
      publishedAt: '2026-11-29T08:15:00.000Z',
      snippet: 'Exclusive: The company says it is ‘faster’',
      fullText: 'OpenAI on Sunday launched a new model. The full article body goes here.',
    });
    expect(second).toMatchObject({ snippet: null, fullText: null });
  });

  it('builds the request: q, newest first, from-date, fields, page size, key from env', async () => {
    const { fetch, calls } = stubFetch(() => jsonResponse(fixture('guardian.json')));
    await createGuardianSource(config, { fetch, env, now }).fetch(
      { text: 'climate talks', maxAgeDays: 7, limit: 20 },
      { signal },
    );
    const url = new URL(calls[0]!);
    expect(url.origin + url.pathname).toBe('https://content.guardianapis.com/search');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'climate talks',
      'order-by': 'newest',
      'from-date': '2026-11-22',
      'show-fields': 'bodyText,trailText',
      'page-size': '20',
      page: '1',
      'api-key': 'test-key',
    });
  });

  it('omits q for the latest feed and pages up to maxPages', async () => {
    const page = (n: number) => ({
      response: {
        pages: 5,
        results: [
          {
            webUrl: `https://www.theguardian.com/p${n}`,
            webTitle: `Page ${n}`,
            webPublicationDate: '2026-11-29T00:00:00Z',
          },
        ],
      },
    });
    const { fetch, calls } = stubFetch((url) =>
      jsonResponse(page(Number(new URL(url).searchParams.get('page')))),
    );
    const items = await createGuardianSource({ ...config, maxPages: 2 }, { fetch, env, now }).fetch(
      { text: '', maxAgeDays: 7, limit: 50 },
      { signal },
    );
    expect(calls).toHaveLength(2);
    expect(new URL(calls[0]!).searchParams.has('q')).toBe(false);
    expect(items.map((i) => i.title)).toEqual(['Page 1', 'Page 2']);
  });

  it('turns 401/403 into "Guardian API key invalid" without leaking the key', async () => {
    for (const status of [401, 403]) {
      const { fetch } = stubFetch(() => jsonResponse({ message: 'Unauthorized' }, status));
      const err = await createGuardianSource(config, { fetch, env, now })
        .fetch({ text: 'x', maxAgeDays: 7, limit: 10 }, { signal })
        .catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toBe('Guardian API key invalid');
      expect((err as Error).message).not.toContain('test-key');
    }
  });

  it('rejects malformed responses with a friendly error', async () => {
    const { fetch } = stubFetch(() => jsonResponse({ unexpected: true }));
    await expect(
      createGuardianSource(config, { fetch, env, now }).fetch(
        { text: 'x', maxAgeDays: 7, limit: 10 },
        { signal },
      ),
    ).rejects.toThrow('Unexpected response from the Guardian API');
  });
});
