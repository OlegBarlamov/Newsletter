import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analysis, article, json, mockFetch, renderApp } from '../test/utils';

afterEach(() => vi.unstubAllGlobals());

describe('Search page', () => {
  it('loads older articles with nextBefore', async () => {
    const paths = mockFetch((url) => {
      if (url.pathname !== '/api/search') return;
      return url.searchParams.get('before')
        ? json({ results: [article(2)], nextBefore: null })
        : json({ results: [article(1)], nextBefore: '2026-11-30T10:00:00.000Z' });
    });
    renderApp('/');

    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Story 2')).toBeInTheDocument();
    expect(screen.getByText('Story 1')).toBeInTheDocument();
    expect(paths).toContain('/api/search?before=2026-11-30T10%3A00%3A00.000Z');
    expect(screen.getByText('You’re all caught up')).toBeInTheDocument();
  });

  it('shows top stories, searches on Enter and analyzes an article inline', async () => {
    let resolveAnalyze!: (res: Response) => void;
    const paths = mockFetch((url, init) => {
      if (url.pathname === '/api/search') {
        const q = url.searchParams.get('q');
        return json({ results: q ? [article(3, { title: 'Solar library opens' })] : [article(1)] });
      }
      if (url.pathname === '/api/analyses' && init?.method === 'POST')
        return new Promise<Response>((resolve) => (resolveAnalyze = resolve));
    });
    const currentLocation = renderApp('/');

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Top stories');
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refresh/i })).toBeNull();

    // Typing alone does not search; submitting (Enter) does, and puts `q` in the URL.
    const box = screen.getByRole('searchbox', { name: 'Search news' });
    fireEvent.change(box, { target: { value: ' solar ' } });
    expect(paths.filter((p) => p.startsWith('/api/search'))).toEqual(['/api/search']);
    fireEvent.submit(box.closest('form')!);
    expect(await screen.findByText('Solar library opens')).toBeInTheDocument();
    expect(currentLocation()).toBe('/?q=solar');
    expect(paths).toContain('/api/search?q=solar');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Results for “solar”');

    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }));
    expect(await screen.findByRole('button', { name: 'Analyzing…' })).toBeDisabled();
    resolveAnalyze(
      json({
        analysis: analysis({ result: { ...analysis().result!, inputTruncated: true } }),
        cached: false,
      }),
    );
    expect(await screen.findByText('The library opened.')).toBeInTheDocument();
    expect(screen.getByText('Positive')).toBeInTheDocument();
    expect(screen.getByText('Full text')).toBeInTheDocument();
    expect(screen.getByText('truncated')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /open detail page/i })).toHaveAttribute(
      'href',
      '/history/1',
    );
  });

  it('shows a clear message per analyze error code', async () => {
    mockFetch((url, init) => {
      if (url.pathname === '/api/search') return json({ results: [article(1)] });
      if (init?.method === 'POST')
        return json({ error: { code: 'LLM_TIMEOUT', message: 'raw server text' } }, 504);
    });
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The analysis timed out');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says honestly when a paywalled article was not summarized', async () => {
    mockFetch((url, init) => {
      if (url.pathname === '/api/search') return json({ results: [article(1)] });
      if (init?.method === 'POST') {
        const paywalled = analysis({ contentStatus: 'paywalled', result: null });
        return json({ analysis: paywalled, cached: false });
      }
    });
    renderApp('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Analyze' }));
    expect(
      await screen.findByText(/behind a paywall, so it was not summarized/),
    ).toBeInTheDocument();
    expect(screen.getByText('Paywalled')).toBeInTheDocument();
    expect(screen.queryByText('TL;DR')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows the server message with a retry when the news source is unavailable', async () => {
    let fail = true;
    mockFetch((url) => {
      if (url.pathname !== '/api/search') return undefined;
      if (fail)
        return json(
          { error: { code: 'SOURCE_UNAVAILABLE', message: 'The news source is out of quota.' } },
          503,
        );
      return json({ results: [article(1)] });
    });
    renderApp('/?q=storm');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Search failed');
    expect(alert).toHaveTextContent('The news source is out of quota.');

    fail = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
  });
});
