import type { ErrorCode } from '@news-insight/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analysis,
  analyzeResponse,
  apiError,
  article,
  searchPage,
  sourcesResponse,
} from '../test/fixtures';
import { currentLocation, json, mockFetch, renderApp, requestedPaths } from '../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const searchCalls = (fetchMock: ReturnType<typeof mockFetch>) =>
  requestedPaths(fetchMock).filter((p) => p.startsWith('/api/search'));

describe('Search page', () => {
  it('shows results and warnings, and analyzes an article inline', async () => {
    let resolveAnalyze!: (res: Response) => void;
    const fetchMock = mockFetch((url, init) => {
      if (url.pathname === '/api/search')
        return searchPage(
          [
            article(1, { title: 'Solar library opens' }),
            article(1, { url: 'https://example.com/b', title: 'Old one', analysisId: '7' }),
          ],
          null,
          [{ sourceId: 'mock-feed', message: 'Mock RSS Feed timed out' }],
        );
      if (url.pathname === '/api/analyses' && init?.method === 'POST')
        return new Promise<Response>((resolve) => {
          resolveAnalyze = resolve;
        });
    });
    // A legacy `days` param from an old saved link is ignored.
    renderApp('/?q=solar&days=7');

    expect(await screen.findByText('Solar library opens')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Results for “solar”');
    expect(screen.getByText('Some sources could not be searched:')).toBeInTheDocument();
    expect(screen.getByText('Mock RSS Feed timed out')).toBeInTheDocument();
    expect(screen.getAllByText('2 hours ago')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'View analysis' })).toHaveAttribute(
      'href',
      '/history/7',
    );
    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=solar', expect.anything());
    expect(document.title).toBe('“solar” · News Insight');

    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }));
    // Inline loading while the analysis runs.
    expect(await screen.findByRole('button', { name: 'Analyzing…' })).toBeDisabled();
    expect(
      screen.getByText('Fetching the article and generating the analysis…'),
    ).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([u]) => u === '/api/analyses')!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      url: 'https://example.com/1',
      title: 'Solar library opens',
    });

    resolveAnalyze(analyzeResponse(analysis({ contentStatus: 'partial' })));
    expect(await screen.findByText('The library opened.')).toBeInTheDocument();
    expect(screen.getByText('Positive')).toBeInTheDocument();
    expect(screen.getByText('Partial')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
    expect(screen.queryByText(/Previously analyzed/)).toBeNull();
    // The post-analysis "Open detail page" is a real link.
    expect(screen.getByRole('link', { name: /open detail page/i })).toHaveAttribute(
      'href',
      '/history/1',
    );
  });

  it('notes when the analysis is a stored (cached) result', async () => {
    mockFetch((url, init) => {
      if (url.pathname === '/api/search') return searchPage([article(1)]);
      if (url.pathname === '/api/analyses' && init?.method === 'POST')
        return analyzeResponse(analysis(), true);
    });
    renderApp('/?q=solar');
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze' }));
    expect(
      await screen.findByText('Previously analyzed — showing the stored result.'),
    ).toBeInTheDocument();
  });

  it('shows the API error message with a retry when search fails', async () => {
    mockFetch(() => json({ error: { code: 'VALIDATION_ERROR', message: 'q is too long' } }, 400));
    renderApp('/?q=x');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('q is too long');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows Top stories (the latest feed) when there is no query', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/search') return searchPage([article(1), article(2)]);
      if (url.pathname === '/api/sources') return sourcesResponse([]);
    });
    renderApp('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Top stories');
    expect(
      screen.getByText('The latest articles from all sources, newest first'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull(); // no date-range picker
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/search', expect.anything());
    expect(document.title).toBe('Top stories · News Insight');

    // Searching switches to results; clearing returns to Top stories.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search news' }), {
      target: { value: 'storm' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('heading', { name: 'Results for “storm”' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByRole('heading', { name: 'Top stories' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search news' })).toHaveValue('');
    // The stale debounced "storm" never brings the search back.
    await new Promise((r) => setTimeout(r, 500));
    expect(currentLocation()).toBe('/');
  });

  it('searches as you type once the input settles (debounced)', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/search')
        return searchPage([article(1, { title: `Hit for ${url.searchParams.get('q') || 'top'}` })]);
      if (url.pathname === '/api/sources') return sourcesResponse([]);
    });
    renderApp('/');
    await screen.findByText('Hit for top');
    const box = screen.getByRole('searchbox', { name: 'Search news' });

    // One character does not search on its own.
    fireEvent.change(box, { target: { value: 'a' } });
    await new Promise((r) => setTimeout(r, 500));
    expect(currentLocation()).toBe('/');

    // Fast typing results in one request, for the final value.
    fireEvent.change(box, { target: { value: 'ai' } });
    fireEvent.change(box, { target: { value: 'ai chi' } });
    fireEvent.change(box, { target: { value: 'ai chips' } });
    expect(await screen.findByText('Hit for ai chips')).toBeInTheDocument();
    expect(currentLocation()).toBe('/?q=ai+chips');
    expect(searchCalls(fetchMock)).toEqual(['/api/search', '/api/search?q=ai+chips']);
  });

  it('"Load more" appends the next page with the stateless cursor and hides at the end', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/search') {
        return url.searchParams.get('cursor') === 'c1'
          ? searchPage([article(3)])
          : searchPage([article(1), article(2)], 'c1');
      }
      if (url.pathname === '/api/sources') return sourcesResponse([]);
    });
    renderApp('/');
    expect(await screen.findByText('Story 2')).toBeInTheDocument();
    expect(screen.queryByText(/all caught up/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Story 3')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Story 1',
      'Story 2',
      'Story 3',
    ]);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/search?cursor=c1', expect.anything());
  });

  it('keeps loaded results and offers a retry when the next page fails', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/search')
        return url.searchParams.get('cursor')
          ? apiError('INVALID_CURSOR', 'Invalid cursor')
          : searchPage([article(1)], 'c1');
    });
    renderApp('/?q=ai');
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load more articles');
    expect(alert).toHaveTextContent('Invalid cursor');
    expect(screen.getByText('Story 1')).toBeInTheDocument();
  });
});

describe('Analyze errors', () => {
  const analyzeWith = (respond: () => Response) => {
    const fetchMock = mockFetch((url, init) => {
      if (url.pathname === '/api/search') return searchPage([article(1)]);
      if (url.pathname === '/api/analyses' && init?.method === 'POST') return respond();
    });
    renderApp('/?q=solar');
    return fetchMock;
  };
  const clickAnalyze = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze' }));

  it.each<[ErrorCode, number, string, RegExp, boolean]>([
    ['NO_CONTENT', 422, 'Nothing to analyze', /could not get any text/, false],
    ['RATE_LIMITED', 429, 'Too many analyses', /wait a minute/, true],
    ['LLM_INVALID_OUTPUT', 502, 'The AI returned an unusable answer', /did not pass/, true],
    ['LLM_UNAVAILABLE', 503, 'The AI service is unavailable', /quota or rate limit/, true],
    ['LLM_TIMEOUT', 504, 'The analysis timed out', /took too long/, true],
  ])('%s (%i) shows a clear message', async (code, status, title, message, retryable) => {
    analyzeWith(() => apiError(code, 'raw server text'));
    await clickAnalyze();
    const alert = await screen.findByRole('alert');
    expect(apiError(code).status).toBe(status);
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent(message);
    expect(alert).not.toHaveTextContent('raw server text');
    expect(within(alert).queryByRole('button', { name: 'Try again' }) !== null).toBe(retryable);
  });

  it('includes the Retry-After wait for 429', async () => {
    analyzeWith(() => apiError('RATE_LIMITED', 'Too many', { 'Retry-After': '30' }));
    await clickAnalyze();
    expect(await screen.findByRole('alert')).toHaveTextContent('(Retry in 30 s.)');
  });

  it('maps a bare gateway 504 (no API body) to the timeout message', async () => {
    analyzeWith(() => new Response('Gateway Timeout', { status: 504 }));
    await clickAnalyze();
    expect(await screen.findByRole('alert')).toHaveTextContent('The analysis timed out');
  });

  it('shows the server message for other errors, and "Try again" re-runs the analysis', async () => {
    let attempts = 0;
    const fetchMock = analyzeWith(() =>
      ++attempts === 1 ? apiError('INTERNAL_ERROR', 'Database unavailable') : analyzeResponse(),
    );
    await clickAnalyze();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Analysis failed');
    expect(alert).toHaveTextContent('Database unavailable');

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('The library opened.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(requestedPaths(fetchMock).filter((p) => p === '/api/analyses')).toHaveLength(2);
  });
});
