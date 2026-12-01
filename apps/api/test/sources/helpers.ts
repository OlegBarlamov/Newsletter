import { readFileSync } from 'node:fs';
import type { FetchFn } from '../../src/sources/http';

export const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** A `fetch` stub that answers from a handler and records requested URLs. */
export function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  const fetch: FetchFn = async (input) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  };
  return { fetch, calls };
}

export const xmlResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'application/rss+xml' } });

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
