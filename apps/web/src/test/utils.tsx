import type { Analysis, SearchResult } from '@news-insight/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const article = (n: number, overrides: Partial<SearchResult> = {}): SearchResult => ({
  url: `https://example.com/${n}`,
  title: `Story ${n}`,
  sourceId: 'mock',
  outlet: 'Northwind Herald',
  publishedAt: new Date(Date.now() - (n + 1) * 3_600_000).toISOString(),
  snippet: `Snippet ${n}.`,
  signature: `signature-${n}`,
  ...overrides,
});

/** Typed with the shared `Analysis`, so a fixture that drifts from the contract fails to compile. */
export const analysis = (overrides: Partial<Analysis> = {}): Analysis => ({
  id: '1',
  article: article(1, { title: 'Solar library opens' }),
  contentStatus: 'full',
  result: {
    tldr: 'The library opened.',
    keyPoints: ['One.', 'Two.', 'Three.'],
    sentiment: { label: 'positive', score: 0.8, rationale: 'Upbeat tone.' },
    inputTruncated: false,
    llmProvider: 'mock',
    llmModel: 'mock-lexicon-v1',
  },
  createdAt: new Date().toISOString(),
  ...overrides,
});

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response> | undefined;

/** Stub `fetch`; unmatched requests get a 404 in the API error shape. Returns the request paths. */
export function mockFetch(handler: Handler) {
  const paths: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    paths.push(String(input));
    const url = new URL(String(input), 'http://localhost');
    return (
      (await handler(url, init)) ??
      json({ error: { code: 'NOT_FOUND', message: `No mock for ${url.pathname}` } }, 404)
    );
  });
  return paths;
}

/** Renders the app at `path`; returns a getter for the current in-app URL (`pathname + search`). */
export function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return () => router.state.location.pathname + router.state.location.search;
}
