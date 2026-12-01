import type { SourceSummary } from '@news-insight/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiError,
  article,
  minutesAgo,
  refreshResponse,
  searchPage,
  source,
  sourcesResponse,
} from '../test/fixtures';
import { mockFetch, renderApp } from '../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const refreshButton = () => screen.getByRole('button', { name: /^Refresh(ing…)?$/ });

/** Top stories with the given sources; `onRefresh` answers `POST /api/feed/refresh`. */
function setup(getSources: () => SourceSummary[], onRefresh?: () => Response | Promise<Response>) {
  return mockFetch((url, init) => {
    if (url.pathname === '/api/search') return searchPage([article(1)]);
    if (url.pathname === '/api/sources') return sourcesResponse(getSources());
    if (url.pathname === '/api/feed/refresh' && init?.method === 'POST') return onRefresh?.();
  });
}

describe('Top stories refresh', () => {
  it('shows "Updated X ago" from the newest successful fetch of an enabled source', async () => {
    setup(() => [
      source('wire', 'Wire', { lastFetchedAt: minutesAgo(20), lastStatus: 'ok', lastItems: 5 }),
      source('feed', 'Feed', { lastFetchedAt: minutesAgo(1), lastStatus: 'error' }),
      source('off', 'Off', { lastFetchedAt: minutesAgo(0), lastStatus: 'ok' }, false),
    ]);
    renderApp('/');
    expect(await screen.findByText(/Updated/)).toHaveTextContent('Updated 20 minutes ago');
    // One source (the failing one) can be fetched again now, so Refresh is enabled.
    expect(refreshButton()).toBeEnabled();
  });

  it('says "Not updated yet" before the first fetch, and has no Refresh on search results', async () => {
    setup(() => [source('wire', 'Wire')]);
    const { unmount } = renderApp('/');
    expect(await screen.findByText('Not updated yet')).toBeInTheDocument();
    expect(refreshButton()).toBeEnabled();
    unmount();

    renderApp('/?q=ai');
    expect(await screen.findByText('Story 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Refresh(ing…)?$/ })).toBeNull();
  });

  it('refreshes, shows the per-source summary, then disables the button for the cooldown', async () => {
    let refreshed = false;
    let resolveRefresh!: (res: Response) => void;
    const fetchMock = setup(
      () =>
        refreshed
          ? [
              source('wire', 'Wire', { lastFetchedAt: minutesAgo(0), lastStatus: 'ok' }),
              source('feed', 'Feed', { lastFetchedAt: minutesAgo(5), lastStatus: 'skipped' }),
              source('broken', 'Broken', { lastFetchedAt: minutesAgo(0), lastStatus: 'error' }),
            ]
          : [source('wire', 'Wire'), source('feed', 'Feed'), source('broken', 'Broken')],
      () =>
        new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    renderApp('/');
    await screen.findByText('Not updated yet');

    fireEvent.click(refreshButton());
    // Disabled while the refresh runs.
    await waitFor(() => expect(refreshButton()).toBeDisabled());
    expect(refreshButton()).toHaveTextContent('Refreshing…');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/feed/refresh',
      expect.objectContaining({ method: 'POST' }),
    );

    refreshed = true;
    resolveRefresh(
      refreshResponse([
        { id: 'wire', status: 'ok', items: 12 },
        { id: 'feed', status: 'skipped', items: 0 },
        { id: 'broken', status: 'error', items: 0, error: 'Fixture source unavailable' },
      ]),
    );

    const summary = await screen.findByRole('status', { name: 'Refresh summary' });
    expect(summary).toHaveTextContent('Refreshed: 12 items from 1 source · 1 skipped · 1 failed.');
    const rows = within(summary)
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(rows).toEqual([
      'Wire12 items',
      'Feedskipped (refreshed recently)',
      'Brokenfailed: Fixture source unavailable',
    ]);

    // The status is refetched: every source is now within the 15-minute cooldown.
    expect(await screen.findByText(/next refresh in 10 min/)).toBeInTheDocument();
    expect(screen.getByText(/Updated/)).toHaveTextContent('Updated just now');
    expect(refreshButton()).toBeDisabled();
    // Top stories is refetched too.
    expect(fetchMock.mock.calls.filter(([u]) => u === '/api/search')).toHaveLength(2);

    fireEvent.click(within(summary).getByRole('button', { name: 'Dismiss refresh summary' }));
    await waitFor(() =>
      expect(screen.queryByRole('status', { name: 'Refresh summary' })).toBeNull(),
    );
  });

  it('is disabled on load while every enabled source is within its cooldown', async () => {
    setup(() => [
      source('wire', 'Wire', { lastFetchedAt: minutesAgo(2), lastStatus: 'ok' }),
      source('feed', 'Feed', { lastFetchedAt: minutesAgo(4), lastStatus: 'ok' }),
      source('off', 'Off', {}, false),
    ]);
    renderApp('/');
    expect(await screen.findByText(/next refresh in 11 min/)).toBeInTheDocument();
    expect(refreshButton()).toBeDisabled();
  });

  it('reports when every source was skipped', async () => {
    setup(
      () => [source('wire', 'Wire')],
      () => refreshResponse([{ id: 'wire', status: 'skipped', items: 0 }]),
    );
    renderApp('/');
    await screen.findByText('Not updated yet');
    fireEvent.click(refreshButton());
    expect(await screen.findByRole('status', { name: 'Refresh summary' })).toHaveTextContent(
      'Already up to date',
    );
  });

  it('shows the API error when the refresh fails', async () => {
    setup(
      () => [source('wire', 'Wire')],
      () => apiError('NOT_IMPLEMENTED', 'Feed refresh is not implemented'),
    );
    renderApp('/');
    await screen.findByText('Not updated yet');
    fireEvent.click(refreshButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Refresh failed');
    expect(alert).toHaveTextContent('Feed refresh is not implemented');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
