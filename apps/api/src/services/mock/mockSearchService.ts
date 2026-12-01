import type { SearchWarning } from '@news-insight/shared';
import type { LiveSearch, LiveSearchCriteria, LiveSearchOutcome } from '../../search/liveSearch';
import { buildMockArticles, MOCK_FLAKY_SOURCE_ID, MOCK_SOURCES } from './mockArticles';

/**
 * Fixture-backed search. Filters by keyword (every term must appear in the title or snippet)
 * and by the `maxAgeDays` recency window; an empty query returns the latest feed. A query
 * containing "fail" simulates one source failing.
 */
export class MockSearchService implements LiveSearch {
  constructor(private readonly now: () => Date = () => new Date()) {}

  listSources() {
    return MOCK_SOURCES;
  }

  async search({ q, maxAgeDays }: LiveSearchCriteria): Promise<LiveSearchOutcome> {
    const now = this.now();
    const cutoff = now.getTime() - maxAgeDays * 86_400_000;
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const warnings: SearchWarning[] = [];

    const simulateFailure = terms.some((t) => t.includes('fail'));
    if (simulateFailure) {
      const source = MOCK_SOURCES.find((s) => s.id === MOCK_FLAKY_SOURCE_ID);
      warnings.push({
        sourceId: MOCK_FLAKY_SOURCE_ID,
        message: `${source?.name ?? MOCK_FLAKY_SOURCE_ID} timed out after 8s (simulated failure)`,
      });
    }
    const searchTerms = terms.filter((t) => !t.includes('fail'));

    const results = buildMockArticles(now)
      .filter((a) => !(simulateFailure && a.sourceId === MOCK_FLAKY_SOURCE_ID))
      .filter((a) => a.publishedAt === null || Date.parse(a.publishedAt) >= cutoff)
      .filter((a) => {
        const haystack = `${a.title} ${a.snippet ?? ''}`.toLowerCase();
        return searchTerms.every((t) => haystack.includes(t));
      })
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

    return { results, warnings };
  }
}
