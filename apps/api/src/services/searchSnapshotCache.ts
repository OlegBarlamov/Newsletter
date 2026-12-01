import { randomUUID } from 'node:crypto';
import type { ArticleRef } from '@news-insight/shared';

export interface SearchSnapshotCacheOptions {
  /** How long a snapshot stays readable. Default 5 minutes. */
  ttlMs?: number;
  /** Oldest snapshots are evicted beyond this count. Default 50. */
  maxEntries?: number;
  /** Injectable clock (ms since epoch) for tests. */
  now?: () => number;
}

interface Entry {
  results: ArticleRef[];
  expiresAt: number;
}

/**
 * In-memory store of merged / deduped / sorted search results, keyed by `searchId` (SPEC §4).
 * Page 1 creates a snapshot; later pages read from it, so the order is stable and nothing repeats.
 */
export class SearchSnapshotCache {
  private readonly entries = new Map<string, Entry>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: SearchSnapshotCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? 5 * 60_000;
    this.maxEntries = options.maxEntries ?? 50;
    this.now = options.now ?? Date.now;
  }

  /** Store a snapshot and return its `searchId`. */
  save(results: ArticleRef[]): string {
    this.pruneExpired();
    // Map iteration order is insertion order, so the first key is the oldest snapshot.
    while (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
    const searchId = randomUUID();
    this.entries.set(searchId, { results, expiresAt: this.now() + this.ttlMs });
    return searchId;
  }

  /** The snapshot, or `null` if it is unknown, evicted or expired. */
  get(searchId: string): ArticleRef[] | null {
    const entry = this.entries.get(searchId);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(searchId);
      return null;
    }
    return entry.results;
  }

  get size() {
    return this.entries.size;
  }

  private pruneExpired() {
    const now = this.now();
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(id);
    }
  }
}
