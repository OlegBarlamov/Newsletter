import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';
import { LocationProbe } from './LocationProbe';

export const json = (body: unknown, status = 200, headers?: HeadersInit) => {
  const allHeaders = new Headers(headers);
  allHeaders.set('content-type', 'application/json');
  return new Response(JSON.stringify(body), { status, headers: allHeaders });
};

type Handler = (
  url: URL,
  init?: RequestInit,
) => Response | undefined | Promise<Response | undefined>;

/** Stub `fetch` with a router; unmatched requests get a 404 in the API error shape. */
export function mockFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    return (
      (await handler(url, init)) ??
      json({ error: { code: 'NOT_FOUND', message: `No mock for ${url.pathname}` } }, 404)
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Paths and query strings the app requested, e.g. `/api/analyses?sentiment=negative`. */
export const requestedPaths = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.map(([input]) => String(input));

/** The current in-app URL (`pathname + search`), as shown by `LocationProbe`. */
export const currentLocation = () => screen.getByTestId('location').textContent;

export function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
