import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analysis, article, json, mockFetch, renderApp } from '../test/utils';

afterEach(() => vi.unstubAllGlobals());

const item = (n: number) =>
  analysis({ id: `a${n}`, article: article(n, { title: `Analyzed ${n}` }) });

describe('History page', () => {
  it('keeps the filters in the URL and loads more by offset', async () => {
    const paths = mockFetch((url) => {
      if (url.pathname === '/api/sources')
        return json({ sources: [{ id: 'mock', name: 'Mock news' }] });
      if (url.pathname === '/api/analyses') {
        const offset = Number(url.searchParams.get('offset'));
        return offset === 0
          ? json({ items: [item(1)], nextOffset: 1 })
          : json({ items: [item(2)], nextOffset: null });
      }
    });
    const currentLocation = renderApp('/history?sentiment=negative');
    expect(await screen.findByText('Analyzed 1')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sentiment' })).toHaveValue('negative');
    await screen.findByRole('option', { name: 'Mock news' });

    // The selects apply on change.
    fireEvent.change(screen.getByRole('combobox', { name: 'Source' }), {
      target: { value: 'mock' },
    });
    expect(currentLocation()).toBe('/history?sentiment=negative&sourceId=mock');

    // The text filter applies only on Enter.
    const box = screen.getByRole('searchbox', { name: 'Search history' });
    fireEvent.change(box, { target: { value: ' rates ' } });
    expect(currentLocation()).toBe('/history?sentiment=negative&sourceId=mock');
    fireEvent.submit(box.closest('form')!);
    expect(currentLocation()).toBe('/history?sentiment=negative&sourceId=mock&q=rates');
    await waitFor(() =>
      expect(paths).toContain('/api/analyses?q=rates&sentiment=negative&sourceId=mock&offset=0'),
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Analyzed 2')).toBeInTheDocument();
    expect(paths).toContain('/api/analyses?q=rates&sentiment=negative&sourceId=mock&offset=1');
    expect(screen.getByText('You’re all caught up')).toBeInTheDocument();
  });
});
