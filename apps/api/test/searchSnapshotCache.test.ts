import { describe, expect, it } from 'vitest';
import { SearchSnapshotCache } from '../src/services/searchSnapshotCache';

describe('SearchSnapshotCache', () => {
  it('expires snapshots after the TTL', () => {
    let now = 1_000;
    const cache = new SearchSnapshotCache({ ttlMs: 100, now: () => now });
    const id = cache.save([]);
    now += 99;
    expect(cache.get(id)).toEqual([]);
    now += 1;
    expect(cache.get(id)).toBeNull();
  });

  it('evicts the oldest snapshot beyond maxEntries', () => {
    const cache = new SearchSnapshotCache({ maxEntries: 2 });
    const a = cache.save([]);
    const b = cache.save([]);
    const c = cache.save([]);
    expect(cache.size).toBe(2);
    expect(cache.get(a)).toBeNull();
    expect(cache.get(b)).not.toBeNull();
    expect(cache.get(c)).not.toBeNull();
  });
});
