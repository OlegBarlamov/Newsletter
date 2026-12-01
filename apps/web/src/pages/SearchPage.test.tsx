import type {
  AddToReadingListResponse,
  AnalyzeResponse,
  ArticleRef,
  ReadingListResponse,
  SearchResponse,
  SearchResult,
} from '@news-insight/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyReadingList, json, mockFetch, renderApp } from '../test/renderApp';

const article = (n: number, overrides: Partial<SearchResult> = {}): SearchResult => ({
  url: `https://example.com/${n}`,
  title: `Story ${n}`,
  sourceId: 'mock-wire',
  outlet: 'Northwind Herald',
  publishedAt: new Date(Date.now() - (n + 1) * 3_600_000).toISOString(),
  snippet: `Snippet ${n}.`,
  ...overrides,
});

const page = (results: SearchResponse['results'], nextCursor: string | null = null) =>
  ({ results, warnings: [], nextCursor }) satisfies SearchResponse;

const analyzeResponse: AnalyzeResponse = {
  cached: false,
  analysis: {
    id: '1',
    tldr: 'The library opened.',
    keyPoints: ['One.', 'Two.', 'Three.'],
    sentiment: { label: 'positive', score: 0.8, rationale: 'Upbeat tone.' },
    article: article(1, { title: 'Solar library opens' }),
    contentStatus: 'partial',
    inputTruncated: false,
    llmProvider: 'mock',
    llmModel: 'mock-lexicon-v1',
    createdAt: new Date().toISOString(),
  },
};

afterEach(() => vi.unstubAllGlobals());

describe('Search page', () => {
  it('shows results and warnings, and analyzes an article inline', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url.pathname === '/api/search')
        return json({
          ...page([
            article(1, { title: 'Solar library opens' }),
            article(1, { url: 'https://example.com/b', title: 'Old one', analysisId: '7' }),
          ]),
          warnings: [{ sourceId: 'mock-feed', message: 'Mock RSS Feed timed out' }],
        });
      if (url.pathname === '/api/analyses' && init?.method === 'POST') return json(analyzeResponse);
      if (url.pathname === '/api/reading-list') return json(emptyReadingList);
    });
    // A legacy `days` param from an old bookmark is ignored.
    renderApp('/?q=solar&days=7');

    expect(await screen.findByText('Solar library opens')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Results for “solar”');
    expect(screen.getByText('Mock RSS Feed timed out')).toBeInTheDocument();
    expect(screen.getAllByText('2 hours ago')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'View analysis' })).toHaveAttribute(
      'href',
      '/history/7',
    );
    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=solar', expect.anything());
    expect(document.title).toBe('“solar” · News Insight');

    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }));
    expect(await screen.findByText('The library opened.')).toBeInTheDocument();
    expect(screen.getByText('Positive')).toBeInTheDocument();
    expect(screen.getByText('Partial')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
    // The post-analysis "Open detail page" is a real link.
    expect(screen.getByRole('link', { name: /open detail page/i })).toHaveAttribute(
      'href',
      '/history/1',
    );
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
      if (url.pathname === '/api/search') return json(page([article(1), article(2)]));
      if (url.pathname === '/api/reading-list') return json(emptyReadingList);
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
  });

  it('"Load more" appends the next page and hides at the end', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.pathname === '/api/search') {
        return url.searchParams.get('cursor') === 'c1'
          ? json(page([article(3)]))
          : json(page([article(1), article(2)], 'c1'));
      }
      if (url.pathname === '/api/reading-list') return json(emptyReadingList);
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

  it('restarts the search from page 1 when the cursor has expired (410)', async () => {
    let firstPageCalls = 0;
    mockFetch((url) => {
      if (url.pathname === '/api/search') {
        if (url.searchParams.get('cursor')) {
          return json({ error: { code: 'CURSOR_EXPIRED', message: 'expired' } }, 410);
        }
        firstPageCalls++;
        return json(page([article(firstPageCalls)], 'stale'));
      }
      if (url.pathname === '/api/reading-list') return json(emptyReadingList);
    });
    renderApp('/');
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText(/search was refreshed/)).toBeInTheDocument();
    expect(await screen.findByText('Story 2')).toBeInTheDocument();
    expect(screen.queryByText('Story 1')).toBeNull();
    expect(firstPageCalls).toBe(2);
  });
});

describe('To Read bookmark', () => {
  it('toggles optimistically and rolls back when the request fails', async () => {
    let rejectPut: (res: Response) => void = () => {};
    mockFetch((url, init) => {
      if (url.pathname === '/api/search') return json(page([article(1)]));
      if (url.pathname === '/api/reading-list' && init?.method === 'PUT') {
        return new Promise<Response>((resolve) => (rejectPut = resolve));
      }
      if (url.pathname === '/api/reading-list') return json(emptyReadingList);
    });
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Save to To Read' }));

    // Optimistic: the toggle flips before the server answers.
    expect(await screen.findByRole('button', { name: 'Remove from To Read' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    rejectPut(json({ error: { code: 'INTERNAL_ERROR', message: 'Database is down' } }, 500));
    expect(await screen.findByRole('button', { name: 'Save to To Read' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down');
  });

  it('saves, shows a toast and updates the nav count', async () => {
    let saved: ReadingListResponse = emptyReadingList;
    mockFetch(async (url, init) => {
      if (url.pathname === '/api/search') return json(page([article(1)]));
      if (url.pathname === '/api/reading-list' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as ArticleRef;
        const item = { id: '42', article: body, addedAt: new Date().toISOString() };
        saved = { items: [item], nextCursor: null, total: 1 };
        return json({ item, created: true } satisfies AddToReadingListResponse, 201);
      }
      if (url.pathname === '/api/reading-list') return json(saved);
    });
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Save to To Read' }));
    expect(await screen.findByText('Saved to To Read')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove from To Read' })).not.toHaveAttribute(
      'aria-disabled',
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'To Read 1 saved' })).toBeInTheDocument(),
    );
  });

  it('lists saved articles on the To Read page and removes them optimistically', async () => {
    const item = { id: '5', article: article(1), addedAt: new Date().toISOString() };
    let list: ReadingListResponse = { items: [item], nextCursor: null, total: 1 };
    const fetchMock = mockFetch((url, init) => {
      if (url.pathname === '/api/reading-list/5' && init?.method === 'DELETE') {
        list = emptyReadingList;
        return json(null, 204);
      }
      if (url.pathname === '/api/reading-list') return json(list);
    });
    renderApp('/to-read');
    expect(await screen.findByRole('heading', { name: 'To Read', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    expect(document.title).toBe('To Read · News Insight');

    fireEvent.click(screen.getByRole('button', { name: 'Remove from To Read' }));
    expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse top stories' })).toHaveAttribute('href', '/');
    expect(await screen.findByText('Removed from To Read')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/reading-list/5',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
