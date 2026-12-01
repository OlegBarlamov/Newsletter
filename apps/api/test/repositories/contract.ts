import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AnalysisRecord,
  NewAnalysis,
  NewArticle,
  NewReadingListEntry,
  PageRequest,
  Repositories,
  RepositorySet,
} from '../../src/repositories/types';

/**
 * Behaviour every `Repositories` implementation must have. Run it from a `*.test.ts` file:
 *
 *   runRepositoryContract('sqlite', async () => createSqliteRepositories(':memory:'));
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
        const input = newArticle('n', { publishedAt: null, snippet: null, contentText: null });
        const record = await repos.articles.upsertByNormalizedUrl(input);
        expect(await repos.articles.getById(record.id)).toEqual({ ...input, id: record.id });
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

    describe('reading list', () => {
      it('adds idempotently by normalized URL', async () => {
        const first = await repos.readingList.add(newEntry('a'));
        expect(first).toEqual({
          record: { ...newEntry('a'), id: expect.any(String) },
          created: true,
        });
        const second = await repos.readingList.add(
          newEntry('a', { title: 'Other', addedAt: at(9) }),
        );
        expect(second).toEqual({ record: first.record, created: false });
        expect(await repos.readingList.count()).toBe(1);
      });

      it('removes by id, counts, and lists newest-added first with a keyset', async () => {
        const records = [];
        for (const [i, minute] of [1, 2, 2, 3].entries()) {
          records.push(
            (await repos.readingList.add(newEntry(`r${i}`, { addedAt: at(minute) }))).record,
          );
        }
        expect(await repos.readingList.count()).toBe(4);

        const all = (await repos.readingList.list({ limit: 50 })).items;
        expect(all[0]?.id).toBe(records[3]?.id);
        expect(all.at(-1)?.id).toBe(records[0]?.id);
        expect(all.map((r) => r.addedAt)).toEqual([...all.map((r) => r.addedAt)].sort().reverse());
        const paged = await collect((page) => repos.readingList.list(page), 1);
        expect(paged.map((r) => r.id)).toEqual(all.map((r) => r.id));
        expect((await repos.readingList.list({ limit: 4 })).next).toBeNull();

        expect(await repos.readingList.remove(records[1]!.id)).toBe(true);
        expect(await repos.readingList.remove(records[1]!.id)).toBe(false);
        expect(await repos.readingList.remove('999')).toBe(false);
        expect(await repos.readingList.count()).toBe(3);
        const remaining = (await repos.readingList.list({ limit: 50 })).items.map((r) => r.id);
        expect(remaining).not.toContain(records[1]!.id);

        // Re-adding a removed URL creates a new entry.
        const readded = await repos.readingList.add(newEntry('r1', { addedAt: at(10) }));
        expect(readded.created).toBe(true);
        expect(readded.record.id).not.toBe(records[1]!.id);
      });

      it('returns an empty page when empty', async () => {
        expect(await repos.readingList.list({ limit: 10 })).toEqual({ items: [], next: null });
        expect(await repos.readingList.count()).toBe(0);
      });

      it('looks up entry ids by normalized URL in a batch', async () => {
        const { record } = await repos.readingList.add(newEntry('a'));
        const ids = await repos.readingList.findIdsByNormalizedUrls([url('a'), url('unknown')]);
        expect(ids).toEqual(new Map([[url('a'), record.id]]));
        expect(await repos.readingList.findIdsByNormalizedUrls([])).toEqual(new Map());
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

      it('rolls back writes to all three stores when fn throws', async () => {
        const kept = await repos.articles.upsertByNormalizedUrl(newArticle('kept'));
        const keptEntry = (await repos.readingList.add(newEntry('kept'))).record;

        const boom = new Error('boom');
        await expect(
          repos.transaction(async (tx) => {
            const article = await tx.articles.upsertByNormalizedUrl(newArticle('new'));
            await tx.articles.upsertByNormalizedUrl(newArticle('kept', { title: 'Changed' }));
            await tx.analyses.insertIfAbsent(newAnalysis(article.id));
            await tx.readingList.add(newEntry('new'));
            await tx.readingList.remove(keptEntry.id);
            throw boom;
          }),
        ).rejects.toBe(boom);

        expect(await repos.articles.findByNormalizedUrl(url('new'))).toBeNull();
        expect(await repos.articles.findByNormalizedUrl(url('kept'))).toEqual(kept);
        expect((await repos.analyses.list({}, { limit: 50 })).items).toEqual([]);
        expect(await repos.analyses.findIdsByNormalizedUrls([url('new')])).toEqual(new Map());
        expect(await repos.readingList.count()).toBe(1);
        expect((await repos.readingList.list({ limit: 50 })).items).toEqual([keptEntry]);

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

function newEntry(slug: string, overrides: Partial<NewReadingListEntry> = {}): NewReadingListEntry {
  const { contentText: _c, contentStatus: _s, fetchedAt: _f, ...snapshot } = newArticle(slug);
  return { ...snapshot, addedAt: at(0), ...overrides };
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
