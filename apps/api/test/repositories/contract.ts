import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AnalysisRecord,
  ArticleSearchFilter,
  NewAnalysis,
  NewArticle,
  PageRequest,
  Repositories,
  RepositorySet,
} from '../../src/repositories/types';

/**
 * Behaviour every `Repositories` implementation must have. Run it from a `*.test.ts` file:
 *
 *   runRepositoryContract('pglite', createTestRepositories);
 *
 * `makeRepos` is called before each test and must return empty, isolated repositories.
 */
export function runRepositoryContract(name: string, makeRepos: () => Promise<Repositories>) {
  describe(`Repositories contract: ${name}`, () => {
    let repos: Repositories;
    beforeEach(async () => {
      repos = await makeRepos();
    });

    describe('articles', () => {
      it('upserts by normalized URL: one row, id kept, fields updated', async () => {
        const first = await repos.articles.upsertByNormalizedUrl(newArticle('a'));
        expect(first).toEqual({ ...newArticle('a'), id: expect.any(String) });

        const updated = newArticle('a', {
          url: 'https://example.com/a?utm_source=x',
          title: 'Updated title',
          contentText: 'Longer text.',
          contentStatus: 'full',
          fetchedAt: at(5),
        });
        const second = await repos.articles.upsertByNormalizedUrl(updated);
        expect(second).toEqual({ ...updated, id: first.id });

        expect(await repos.articles.getById(first.id)).toEqual(second);
        expect(await repos.articles.findByNormalizedUrl(url('a'))).toEqual(second);
        const other = await repos.articles.upsertByNormalizedUrl(newArticle('b'));
        expect(other.id).not.toBe(first.id);
      });

      it('returns null for unknown ids and URLs', async () => {
        expect(await repos.articles.getById('999')).toBeNull();
        expect(await repos.articles.findByNormalizedUrl(url('nope'))).toBeNull();
      });

      it('keeps nullable fields as null', async () => {
        const input = newArticle('n', {
          publishedAt: null,
          snippet: null,
          contentText: null,
          contentStatus: null,
        });
        const record = await repos.articles.upsertByNormalizedUrl(input);
        expect(await repos.articles.getById(record.id)).toEqual({ ...input, id: record.id });
      });

      it('insertManyIgnoreExisting inserts only new URLs and leaves existing rows untouched', async () => {
        const existing = await repos.articles.upsertByNormalizedUrl(
          newArticle('a', { contentText: 'Analyzed text.', contentStatus: 'full' }),
        );
        const inserted = await repos.articles.insertManyIgnoreExisting([
          newArticle('a', { title: 'Re-ingested', contentText: null, contentStatus: null }),
          newArticle('b', { contentText: null, contentStatus: null }),
          newArticle('c', { contentText: null, contentStatus: null }),
          newArticle('b', { title: 'Duplicate in batch', contentText: null, contentStatus: null }),
        ]);
        expect(inserted).toBe(2);
        expect(await repos.articles.findByNormalizedUrl(url('a'))).toEqual(existing);
        expect((await repos.articles.findByNormalizedUrl(url('b')))?.title).toBe('Title b');
        expect(await repos.articles.findByNormalizedUrl(url('c'))).not.toBeNull();
        expect(await repos.articles.insertManyIgnoreExisting([])).toBe(0);
      });

      it('search: newest first by sortAt, within the window, every term in title or snippet', async () => {
        const add = (slug: string, minute: number, title: string, snippet: string | null = null) =>
          repos.articles.upsertByNormalizedUrl(
            newArticle(slug, { title, snippet, sortAt: at(minute), publishedAt: at(minute) }),
          );
        const old = await add('old', 1, 'Solar farm opens');
        const solar = await add('solar', 5, 'Solar panels', 'Prices for SOLAR power fall.');
        const storm = await add('storm', 9, 'Storm hits coast', 'Solar farm damaged.');
        const other = await add('other', 7, 'Budget day');

        const ids = async (filter: ArticleSearchFilter) =>
          (await repos.articles.search(filter, { limit: 50 })).items.map((a) => a.id);

        expect(await ids({ since: at(0) })).toEqual([storm.id, other.id, solar.id, old.id]);
        expect(await ids({ q: '', since: at(0) })).toEqual([storm.id, other.id, solar.id, old.id]);
        expect(await ids({ since: at(5) })).toEqual([storm.id, other.id, solar.id]); // inclusive
        expect(await ids({ q: 'solar', since: at(0) })).toEqual([storm.id, solar.id, old.id]);
        expect(await ids({ q: 'solar', since: at(2) })).toEqual([storm.id, solar.id]);
        expect(await ids({ q: 'solar farm', since: at(0) })).toEqual([storm.id, old.id]);
        expect(await ids({ q: 'nothing matches', since: at(0) })).toEqual([]);

        const paged = await collect((page) => repos.articles.search({ since: at(0) }, page), 3);
        expect(paged.map((a) => a.id)).toEqual([storm.id, other.id, solar.id, old.id]);
      });

      it('search pages with a keyset: ties on sortAt broken by id, no overlap', async () => {
        for (const [i, minute] of [1, 2, 2, 2, 3, 3, 4].entries()) {
          await repos.articles.upsertByNormalizedUrl(newArticle(`p${i}`, { sortAt: at(minute) }));
        }
        const all = (await repos.articles.search({ since: at(0) }, { limit: 50 })).items;
        expect(all).toHaveLength(7);
        for (const limit of [1, 2, 3, 7]) {
          const paged = await collect(
            (page) => repos.articles.search({ since: at(0) }, page),
            limit,
          );
          expect(paged.map((a) => a.id)).toEqual(all.map((a) => a.id));
        }
      });

      it('pruneUnanalyzed deletes old articles without an analysis', async () => {
        const oldAnalyzed = await analyzed(repos, 'old-analyzed', { article: { sortAt: at(1) } });
        await repos.articles.upsertByNormalizedUrl(newArticle('old', { sortAt: at(1) }));
        await repos.articles.upsertByNormalizedUrl(newArticle('edge', { sortAt: at(5) }));
        await repos.articles.upsertByNormalizedUrl(newArticle('new', { sortAt: at(9) }));

        expect(await repos.articles.pruneUnanalyzed(at(5))).toBe(1);
        expect(await repos.articles.findByNormalizedUrl(url('old'))).toBeNull();
        expect(await repos.articles.findByNormalizedUrl(url('edge'))).not.toBeNull(); // not before
        expect(await repos.articles.findByNormalizedUrl(url('new'))).not.toBeNull();
        expect(await repos.analyses.getById(oldAnalyzed.id)).not.toBeNull();
        expect(await repos.articles.pruneUnanalyzed(at(5))).toBe(0);
      });
    });

    describe('source status', () => {
      it('is empty at first, then upserts one row per source', async () => {
        expect(await repos.sourceStatus.list()).toEqual([]);
        const ok = {
          sourceId: 'bbc',
          lastFetchedAt: at(1),
          lastStatus: 'ok' as const,
          lastItems: 12,
          lastError: null,
        };
        await repos.sourceStatus.upsert(ok);
        await repos.sourceStatus.upsert({ ...ok, sourceId: 'npr', lastItems: 3 });
        const failed = {
          ...ok,
          lastFetchedAt: at(2),
          lastStatus: 'error' as const,
          lastItems: 0,
          lastError: 'BBC timed out after 8s',
        };
        await repos.sourceStatus.upsert(failed);

        const rows = await repos.sourceStatus.list();
        expect(rows.sort((a, b) => a.sourceId.localeCompare(b.sourceId))).toEqual([
          failed,
          { ...ok, sourceId: 'npr', lastItems: 3 },
        ]);
      });
    });

    describe('analyses', () => {
      it('inserts once per article, then returns the existing record unchanged', async () => {
        const article = await repos.articles.upsertByNormalizedUrl(newArticle('a'));
        const first = await repos.analyses.insertIfAbsent(newAnalysis(article.id));
        expect(first.created).toBe(true);
        expect(first.record).toEqual({ ...newAnalysis(article.id), id: expect.any(String) });

        const second = await repos.analyses.insertIfAbsent(
          newAnalysis(article.id, { tldr: 'Different', createdAt: at(9) }),
        );
        expect(second).toEqual({ record: first.record, created: false });

        expect(await repos.analyses.findByArticleId(article.id)).toEqual(first.record);
        expect(await repos.analyses.getById(first.record.id)).toEqual({
          analysis: first.record,
          article,
        });
      });

      it('round-trips every field (keyPoints, booleans, scores)', async () => {
        const article = await repos.articles.upsertByNormalizedUrl(newArticle('a'));
        const input = newAnalysis(article.id, {
          keyPoints: ['One', 'Two', 'Three', 'Four', 'Five'],
          sentimentLabel: 'negative',
          sentimentScore: -0.75,
          inputTruncated: true,
        });
        const { record } = await repos.analyses.insertIfAbsent(input);
        expect((await repos.analyses.getById(record.id))?.analysis).toEqual({
          ...input,
          id: record.id,
        });
      });

      it('returns null for unknown ids and articles', async () => {
        expect(await repos.analyses.getById('999')).toBeNull();
        expect(await repos.analyses.findByArticleId('999')).toBeNull();
      });

      it('lists newest first and filters by q (title or TL;DR), sentiment and source', async () => {
        const solar = await analyzed(repos, 'solar', {
          article: { title: 'Solar farm opens', sourceId: 'guardian' },
          analysis: { tldr: 'A new farm.', sentimentLabel: 'positive', createdAt: at(1) },
        });
        const storm = await analyzed(repos, 'storm', {
          article: { title: 'Storm hits coast', sourceId: 'bing' },
          analysis: {
            tldr: 'Damage to SOLAR panels.',
            sentimentLabel: 'negative',
            createdAt: at(2),
          },
        });
        const budget = await analyzed(repos, 'budget', {
          article: { title: 'Budget day', sourceId: 'guardian' },
          analysis: { tldr: 'Mixed reactions.', sentimentLabel: 'mixed', createdAt: at(3) },
        });

        const ids = async (filter: Parameters<RepositorySet['analyses']['list']>[0]) =>
          (await repos.analyses.list(filter, { limit: 50 })).items.map((i) => i.analysis.id);

        expect(await ids({})).toEqual([budget.id, storm.id, solar.id]);
        expect(await ids({ q: 'solar' })).toEqual([storm.id, solar.id]); // TL;DR and title
        expect(await ids({ q: 'STORM hits' })).toEqual([storm.id]);
        expect(await ids({ q: 'nothing matches' })).toEqual([]);
        expect(await ids({ sentiment: 'mixed' })).toEqual([budget.id]);
        expect(await ids({ sourceId: 'guardian' })).toEqual([budget.id, solar.id]);
        expect(await ids({ q: 'solar', sourceId: 'guardian' })).toEqual([solar.id]);
        expect(await ids({ q: 'solar', sentiment: 'positive', sourceId: 'bing' })).toEqual([]);

        const [first] = (await repos.analyses.list({ q: 'budget' }, { limit: 1 })).items;
        expect(first?.article.title).toBe('Budget day');
        expect(first?.article.id).toBe(first?.analysis.articleId);
      });

      it('pages with a keyset: stable order on equal timestamps, no overlap, null at the end', async () => {
        // Timestamps 1, 2, 2, 2, 3, 3, 4: ties must be broken consistently by id.
        const created: AnalysisRecord[] = [];
        for (const [i, minute] of [1, 2, 2, 2, 3, 3, 4].entries()) {
          created.push(await analyzed(repos, `p${i}`, { analysis: { createdAt: at(minute) } }));
        }
        const all = (await repos.analyses.list({}, { limit: 50 })).items.map((i) => i.analysis);
        expect(all).toHaveLength(created.length);
        expect(all.map((a) => a.createdAt)).toEqual(
          [...all.map((a) => a.createdAt)].sort().reverse(),
        );

        for (const limit of [1, 2, 3, 7]) {
          const paged = await collect((page) => repos.analyses.list({}, page), limit);
          expect(paged.map((i) => i.analysis.id)).toEqual(all.map((a) => a.id));
        }
        // Same query, same order.
        const again = (await repos.analyses.list({}, { limit: 50 })).items;
        expect(again.map((i) => i.analysis.id)).toEqual(all.map((a) => a.id));

        // A page that is exactly full at the end has `next: null`.
        expect((await repos.analyses.list({}, { limit: 7 })).next).toBeNull();
        expect((await repos.analyses.list({}, { limit: 6 })).next).not.toBeNull();
        // Filters combine with paging.
        const filtered = await collect((page) => repos.analyses.list({ q: 'title p' }, page), 2);
        expect(filtered).toHaveLength(7);
      });

      it('looks up analysis ids by normalized URL in a batch', async () => {
        const a = await analyzed(repos, 'a');
        const b = await analyzed(repos, 'b');
        await repos.articles.upsertByNormalizedUrl(newArticle('no-analysis'));

        const ids = await repos.analyses.findIdsByNormalizedUrls([
          url('a'),
          url('b'),
          url('no-analysis'),
          url('unknown'),
        ]);
        expect(ids).toEqual(
          new Map([
            [url('a'), a.id],
            [url('b'), b.id],
          ]),
        );
        expect(await repos.analyses.findIdsByNormalizedUrls([])).toEqual(new Map());
      });
    });

    describe('transaction', () => {
      it('commits and returns the result of fn', async () => {
        const result = await repos.transaction(async (tx) => {
          const article = await tx.articles.upsertByNormalizedUrl(newArticle('a'));
          return (await tx.analyses.insertIfAbsent(newAnalysis(article.id))).record;
        });
        expect((await repos.analyses.getById(result.id))?.analysis).toEqual(result);
      });

      it('rolls back writes to every store when fn throws', async () => {
        const kept = await repos.articles.upsertByNormalizedUrl(newArticle('kept'));

        const boom = new Error('boom');
        await expect(
          repos.transaction(async (tx) => {
            const article = await tx.articles.upsertByNormalizedUrl(newArticle('new'));
            await tx.articles.upsertByNormalizedUrl(newArticle('kept', { title: 'Changed' }));
            await tx.analyses.insertIfAbsent(newAnalysis(article.id));
            await tx.sourceStatus.upsert({
              sourceId: 'bbc',
              lastFetchedAt: at(1),
              lastStatus: 'ok',
              lastItems: 1,
              lastError: null,
            });
            throw boom;
          }),
        ).rejects.toBe(boom);

        expect(await repos.articles.findByNormalizedUrl(url('new'))).toBeNull();
        expect(await repos.articles.findByNormalizedUrl(url('kept'))).toEqual(kept);
        expect((await repos.analyses.list({}, { limit: 50 })).items).toEqual([]);
        expect(await repos.analyses.findIdsByNormalizedUrls([url('new')])).toEqual(new Map());
        expect(await repos.sourceStatus.list()).toEqual([]);

        // Still usable afterwards.
        await repos.transaction(async (tx) => {
          await tx.articles.upsertByNormalizedUrl(newArticle('after'));
        });
        expect(await repos.articles.findByNormalizedUrl(url('after'))).not.toBeNull();
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const url = (slug: string) => `https://example.com/${slug}`;
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString();

function newArticle(slug: string, overrides: Partial<NewArticle> = {}): NewArticle {
  return {
    url: url(slug),
    urlNormalized: url(slug),
    title: `Title ${slug}`,
    sourceId: 'mock-wire',
    outlet: 'Example News',
    publishedAt: at(0),
    sortAt: at(0),
    snippet: `Snippet ${slug}.`,
    contentText: `Content ${slug}.`,
    contentStatus: 'partial',
    fetchedAt: at(0),
    ...overrides,
  };
}

function newAnalysis(articleId: string, overrides: Partial<NewAnalysis> = {}): NewAnalysis {
  return {
    articleId,
    tldr: 'Summary.',
    keyPoints: ['First', 'Second', 'Third'],
    sentimentLabel: 'neutral',
    sentimentScore: 0,
    sentimentRationale: 'No strong cues.',
    inputTruncated: false,
    llmProvider: 'mock',
    llmModel: 'mock-1',
    createdAt: at(0),
    ...overrides,
  };
}

/** Upsert an article and insert its analysis. */
async function analyzed(
  repos: RepositorySet,
  slug: string,
  overrides: { article?: Partial<NewArticle>; analysis?: Partial<NewAnalysis> } = {},
) {
  const article = await repos.articles.upsertByNormalizedUrl(newArticle(slug, overrides.article));
  return (await repos.analyses.insertIfAbsent(newAnalysis(article.id, overrides.analysis))).record;
}

/** Follow `next` until the end, checking every page respects the limit. */
async function collect<T>(
  fetchPage: (page: PageRequest) => Promise<{ items: T[]; next: PageRequest['after'] | null }>,
  limit: number,
): Promise<T[]> {
  const items: T[] = [];
  let after: PageRequest['after'];
  for (let pages = 0; pages < 100; pages++) {
    const page = await fetchPage({ limit, after });
    expect(page.items.length).toBeLessThanOrEqual(limit);
    items.push(...page.items);
    if (!page.next) return items;
    expect(page.items.length).toBe(limit);
    after = page.next;
  }
  throw new Error('Pagination did not terminate');
}
