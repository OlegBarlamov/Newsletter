import { describe, expect, it } from 'vitest';
import { BROWSER_USER_AGENT, fetchJson, fetchText, HttpError } from '../../src/sources/http';
import type { FetchFn } from '../../src/sources/http';

describe('fetchText', () => {
  it('sends a browser-like User-Agent and returns the body', async () => {
    let headers: RequestInit['headers'];
    const fetch: FetchFn = async (_url, init) => {
      headers = init?.headers;
      return new Response('hello');
    };
    expect(await fetchText('https://x.example/feed', { fetch })).toBe('hello');
    expect(headers).toMatchObject({ 'User-Agent': BROWSER_USER_AGENT });
  });

  it('throws HttpError naming only the host on non-2xx', async () => {
    const fetch: FetchFn = async () => new Response('nope', { status: 500 });
    const err = await fetchText('https://x.example/feed?api-key=secret', { fetch }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.message).toBe('HTTP 500 from x.example');
  });

  it('times out with a friendly error', async () => {
    const fetch: FetchFn = (_url, init) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
      );
    await expect(fetchText('https://slow.example/', { fetch, timeoutMs: 20 })).rejects.toThrow(
      'slow.example timed out after 0.02s',
    );
  });

  it('caps the response size', async () => {
    const fetch: FetchFn = async () => new Response('x'.repeat(2_000));
    await expect(fetchText('https://big.example/', { fetch, maxBytes: 1_000 })).rejects.toThrow(
      'too large',
    );
  });

  it('reports network errors and invalid JSON clearly', async () => {
    const down: FetchFn = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(fetchText('https://down.example/', { fetch: down })).rejects.toThrow(
      'Could not reach down.example',
    );
    const notJson: FetchFn = async () => new Response('<html>');
    await expect(fetchJson('https://api.example/', { fetch: notJson })).rejects.toThrow(
      'Invalid JSON from api.example',
    );
  });
});
