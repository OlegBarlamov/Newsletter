import { describe, expect, it } from 'vitest';
import { source } from '../test/fixtures';
import { cooldownEndsAt, lastUpdatedAt, REFRESH_COOLDOWN_MS } from './sourceStatus';

const T = Date.parse('2026-12-01T12:00:00.000Z');
const at = (minutes: number) => new Date(T + minutes * 60_000).toISOString();

describe('lastUpdatedAt', () => {
  it('is the newest fetch of an enabled source that did not fail', () => {
    expect(
      lastUpdatedAt([
        source('a', 'A', { lastFetchedAt: at(-30), lastStatus: 'ok' }),
        source('b', 'B', { lastFetchedAt: at(-10), lastStatus: 'skipped' }),
        source('c', 'C', { lastFetchedAt: at(-1), lastStatus: 'error' }),
        source('d', 'D', { lastFetchedAt: at(0), lastStatus: 'ok' }, false),
      ]),
    ).toBe(at(-10));
  });

  it('is null before any fetch', () => {
    expect(lastUpdatedAt([source('a', 'A')])).toBeNull();
    expect(lastUpdatedAt([])).toBeNull();
  });
});

describe('cooldownEndsAt', () => {
  it('defaults to the 15-minute SPEC cooldown', () => {
    expect(REFRESH_COOLDOWN_MS).toBe(15 * 60_000);
  });

  it('is when the earliest-fetched enabled source becomes refreshable', () => {
    const sources = [
      source('a', 'A', { lastFetchedAt: at(-2), lastStatus: 'ok' }),
      source('b', 'B', { lastFetchedAt: at(-5), lastStatus: 'error' }),
      source('off', 'Off', {}, false),
    ];
    expect(cooldownEndsAt(sources)).toBe(T + 10 * 60_000);
    expect(cooldownEndsAt(sources, 60_000)).toBe(T - 4 * 60_000);
  });

  it('is null when a source was never fetched, nothing is enabled, or there is no cooldown', () => {
    const fetched = source('a', 'A', { lastFetchedAt: at(-1), lastStatus: 'ok' });
    expect(cooldownEndsAt([fetched, source('b', 'B')])).toBeNull();
    expect(cooldownEndsAt([source('off', 'Off', { lastFetchedAt: at(-1) }, false)])).toBeNull();
    expect(cooldownEndsAt([fetched], 0)).toBeNull();
  });
});
