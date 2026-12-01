import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analysis,
  analysisResponse,
  apiError,
  article,
  historyPage,
  source,
  sourcesResponse,
} from '../test/fixtures';
import { currentLocation, mockFetch, renderApp, requestedPaths } from '../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const historyCalls = (fetchMock: ReturnType<typeof mockFetch>) =>
  requestedPaths(fetchMock).filter((p) => p.startsWith('/api/analyses'));

const SOURCES = [source('mock-wire', 'Mock Wire'), source('mock-feed', 'Mock Feed')];

const items = [
  analysis({ id: 'a1', tldr: 'Rates rise.', article: article(1, { title: 'Bank story' }) }),
  analysis({
    id: 'a2',
    tldr: 'Paywalled take.',
    contentStatus: 'paywalled',
    inputTruncated: true,
    sentiment: { label: 'negative', score: -0.6, rationale: 'Gloomy.' },
    article: article(2, { title: 'Paywalled story' }),
  }),
];

describe('History page', () => {
  it('reads the filters from the URL and sends them to the API', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/sources') return sourcesResponse(SOURCES);
      if (url.pathname === '/api/analyses') return historyPage(items);
    });
    renderApp('/history?q=bank&sentiment=negative&sourceId=mock-feed');

    expect(await screen.findByText('Bank story')).toBeInTheDocument();
    expect(historyCalls(fetchMock)).toEqual([
      '/api/analyses?q=bank&sentiment=negative&sourceId=mock-feed',
    ]);
    expect(screen.getByRole('searchbox', { name: 'Search history' })).toHaveValue('bank');
    expect(screen.getByRole('combobox', { name: 'Sentiment' })).toHaveValue('negative');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Source' })).toHaveValue('mock-feed'),
    );

    // Each row links to the detail page and shows its badges.
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByRole('link')).toHaveAttribute('href', '/history/a1');
    expect(within(rows[1]!).getByText('Negative')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Paywalled')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('truncated')).toBeInTheDocument();
  });

  it('keeps filter changes in the URL', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/sources') return sourcesResponse(SOURCES);
      if (url.pathname === '/api/analyses') return historyPage(items);
    });
    renderApp('/history');
    await screen.findByText('Bank story');
    await screen.findByRole('option', { name: 'Mock Wire' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Sentiment' }), {
      target: { value: 'mixed' },
    });
    expect(currentLocation()).toBe('/history?sentiment=mixed');
    fireEvent.change(screen.getByRole('combobox', { name: 'Source' }), {
      target: { value: 'mock-wire' },
    });
    expect(currentLocation()).toBe('/history?sentiment=mixed&sourceId=mock-wire');

    // The text filter is debounced into the URL.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search history' }), {
      target: { value: ' rates ' },
    });
    await waitFor(() =>
      expect(currentLocation()).toBe('/history?sentiment=mixed&sourceId=mock-wire&q=rates'),
    );
    await waitFor(() =>
      expect(historyCalls(fetchMock).at(-1)).toBe(
        '/api/analyses?q=rates&sentiment=mixed&sourceId=mock-wire',
      ),
    );

    // Choosing "All" removes the param.
    fireEvent.change(screen.getByRole('combobox', { name: 'Sentiment' }), {
      target: { value: '' },
    });
    expect(currentLocation()).toBe('/history?sourceId=mock-wire&q=rates');
  });

  it('ignores an unknown sentiment in the URL', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/analyses') return historyPage(items);
    });
    renderApp('/history?sentiment=angry');
    await screen.findByText('Bank story');
    expect(historyCalls(fetchMock)).toEqual(['/api/analyses']);
    expect(screen.getByRole('combobox', { name: 'Sentiment' })).toHaveValue('');
  });

  it('shows an empty state with a link to search when nothing was analyzed yet', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/analyses') return historyPage([]);
    });
    renderApp('/history');
    expect(await screen.findByText('No analyses yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Find an article' })).toHaveAttribute('href', '/');
  });

  it('shows a filtered empty state that clears every filter', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/analyses') return historyPage(url.search ? [] : items);
    });
    renderApp('/history?q=zzz&sentiment=mixed');
    expect(await screen.findByText('No analyses match these filters')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Bank story')).toBeInTheDocument();
    expect(currentLocation()).toBe('/history');
    expect(screen.getByRole('searchbox', { name: 'Search history' })).toHaveValue('');
    // The stale debounced text does not put `q` back.
    await new Promise((r) => setTimeout(r, 400));
    expect(currentLocation()).toBe('/history');
  });

  it('shows an error state with a retry', async () => {
    let fail = true;
    mockFetch((url) => {
      if (url.pathname === '/api/analyses')
        return fail ? apiError('INTERNAL_ERROR', 'Database unavailable') : historyPage(items);
    });
    renderApp('/history');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load history');
    expect(alert).toHaveTextContent('Database unavailable');

    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Bank story')).toBeInTheDocument();
  });

  it('"Load more" fetches the next page with the cursor', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/analyses')
        return url.searchParams.get('cursor') === 'h1'
          ? historyPage([analysis({ id: 'a3', article: article(3, { title: 'Third' }) })])
          : historyPage(items, 'h1');
    });
    renderApp('/history?sentiment=negative');
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Third')).toBeInTheDocument();
    expect(historyCalls(fetchMock).at(-1)).toBe('/api/analyses?sentiment=negative&cursor=h1');
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
  });
});

describe('Analysis detail page', () => {
  it('shows the full analysis', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/analyses/a2') return analysisResponse(items[1]!);
    });
    renderApp('/history/a2');
    expect(await screen.findByRole('heading', { level: 1, name: 'Paywalled story' })).toBeVisible();
    expect(screen.getByText('Paywalled take.')).toBeInTheDocument();
    expect(screen.getByText('Gloomy.')).toBeInTheDocument();
    expect(screen.getByText(/only the snippet was analyzed/)).toBeInTheDocument();
    expect(document.title).toBe('Paywalled story · News Insight');
    expect(screen.getByRole('link', { name: /back to history/i })).toHaveAttribute(
      'href',
      '/history',
    );
  });

  it('shows "not found" without a retry for a 404', async () => {
    mockFetch((url) => {
      if (url.pathname === '/api/analyses/nope') return apiError('NOT_FOUND', 'Analysis not found');
    });
    renderApp('/history/nope');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Analysis not found');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(document.title).toBe('Analysis not found · News Insight');
  });

  it('offers a retry for other errors', async () => {
    mockFetch(() => apiError('INTERNAL_ERROR', 'Boom'));
    renderApp('/history/a1');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load analysis');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
