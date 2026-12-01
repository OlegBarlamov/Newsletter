import type { ArticleRef } from '@news-insight/shared';
import { describe, expect, it, vi } from 'vitest';
import { ReadabilityExtractor } from '../src/extraction/readabilityExtractor';
import { safeFetchHtml } from '../src/extraction/safeFetch';
import { ApiError } from '../src/lib/errors';

const PUBLIC_IP = [{ address: '93.184.216.34' }];
const publicLookup = async () => PUBLIC_IP;

const article = (snippet: string | null = 'The snippet.'): ArticleRef => ({
  url: 'https://news.example.com/story',
  title: 'Story',
  sourceId: 'mock',
  outlet: 'Example News',
  publishedAt: null,
  snippet,
});

const paragraph = (n: number) =>
  `<p>Paragraph ${n}. The council met on Tuesday to discuss the new bridge, and residents ` +
  `raised concerns about traffic, noise and the cost of the project over the next decade.</p>`;

const page = (body: string, head = '') =>
  `<!doctype html><html><head><title>Story</title>${head}</head>` +
  `<body><nav>Home | World</nav><article><h1>Story</h1>${body}</article></body></html>`;

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });

/** An extractor whose `safeFetchHtml` uses the given fake `fetch` and a public DNS answer. */
function extractorWith(fetch: typeof globalThis.fetch, minFullTextChars = 500) {
  const fetchMock = vi.fn(fetch);
  const extractor = new ReadabilityExtractor({
    minFullTextChars,
    fetchHtml: (url, opts) =>
      safeFetchHtml(url, { ...opts, fetch: fetchMock, lookup: publicLookup }),
  });
  return { extractor, fetchMock };
}

describe('ReadabilityExtractor', () => {
  it('returns the full article text with paragraphs as blank lines', async () => {
    const body = [1, 2, 3, 4, 5, 6].map(paragraph).join('');
    const { extractor, fetchMock } = extractorWith(async () => html(page(body)));

    const result = await extractor.extract(article());
    expect(result.status).toBe('full');
    expect(result.text).toContain('Paragraph 1. The council met');
    expect(result.text).toContain('decade.\n\nParagraph 2.');
    expect(result.text).not.toContain('<p>');
    expect(result.text).not.toContain('Home | World');

    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('manual');
    expect(new Headers(init?.headers).get('user-agent')).toContain('Mozilla/5.0');
  });

  it('marks short text as partial and keeps the longer of text and snippet', async () => {
    const { extractor } = extractorWith(async () => html(page(paragraph(1))));
    const result = await extractor.extract(article('Short.'));
    expect(result.status).toBe('partial');
    expect(result.text).toContain('The council met');
  });

  it('returns the snippet as paywalled when JSON-LD says isAccessibleForFree is false', async () => {
    const jsonLd =
      '<script type="application/ld+json">' +
      JSON.stringify({ '@graph': [{ '@type': 'NewsArticle', isAccessibleForFree: 'False' }] }) +
      '</script>';
    const body = [1, 2, 3, 4, 5, 6].map(paragraph).join('');
    const { extractor } = extractorWith(async () => html(page(body, jsonLd)));
    expect(await extractor.extract(article())).toEqual({
      text: 'The snippet.',
      status: 'paywalled',
    });
  });

  it('returns the snippet as paywalled on 403', async () => {
    const { extractor } = extractorWith(async () => html('Forbidden', 403));
    expect(await extractor.extract(article())).toEqual({
      text: 'The snippet.',
      status: 'paywalled',
    });
  });

  it('falls back to the snippet when a redirect points to a private address', async () => {
    const { extractor, fetchMock } = extractorWith(
      async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }),
    );
    expect(await extractor.extract(article())).toEqual({ text: 'The snippet.', status: 'partial' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws 422 NO_CONTENT when the fetch fails and there is no snippet', async () => {
    const { extractor } = extractorWith(async () => html('Not found', 404));
    const err = await extractor.extract(article(null)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ statusCode: 422, code: 'NO_CONTENT' });
  });
});

describe('safeFetchHtml', () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => html('<p>hi</p>'));

  it('blocks private, loopback, link-local and IPv4-mapped addresses', async () => {
    const blockedHosts = [
      ['http://127.0.0.1/', publicLookup],
      ['http://[::1]/', publicLookup],
      ['http://[::ffff:127.0.0.1]/', publicLookup],
      ['http://169.254.169.254/latest/meta-data', publicLookup],
      ['https://intranet.example.com/', async () => [{ address: '10.1.2.3' }]],
      [
        'https://sneaky.example.com/',
        async () => [...PUBLIC_IP, { address: '::ffff:192.168.0.1' }],
      ],
      ['https://cgnat.example.com/', async () => [{ address: '100.64.0.1' }]],
      ['https://ula.example.com/', async () => [{ address: 'fd12::1' }]],
    ] as const;
    for (const [url, lookup] of blockedHosts) {
      await expect(safeFetchHtml(url, { fetch, lookup })).rejects.toThrow(/private or reserved/);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects non-http schemes', async () => {
    await expect(
      safeFetchHtml('file:///etc/passwd', { fetch, lookup: publicLookup }),
    ).rejects.toThrow(/Unsupported URL scheme/);
    await expect(
      safeFetchHtml('ftp://example.com/', { fetch, lookup: publicLookup }),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stops reading a body larger than 5 MB', async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(new Uint8Array(1024 * 1024).fill(97));
      },
    });
    const bigFetch = async () => new Response(body, { headers: { 'content-type': 'text/html' } });
    await expect(
      safeFetchHtml('https://example.com/', { fetch: bigFetch, lookup: publicLookup }),
    ).rejects.toThrow(/too large/);
    expect(sent).toBeLessThan(10);
  });

  it('rejects non-HTML responses', async () => {
    const pdf = async () =>
      new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
    await expect(
      safeFetchHtml('https://example.com/a.pdf', { fetch: pdf, lookup: publicLookup }),
    ).rejects.toThrow(/not HTML/);
  });
});
