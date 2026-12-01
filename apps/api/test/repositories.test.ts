import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AnalysisResult, SentimentLabel } from '@news-insight/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db';
import { createRepositories, type Repositories } from '../src/repositories';
import type { NewArticle } from '../src/repositories/articleRepository';

let database: Awaited<ReturnType<typeof createDatabase>>;
let repos: Repositories;

beforeEach(async () => {
  database = await createDatabase('memory://');
  repos = createRepositories(database.db);
});
afterEach(() => database.close());

const article = (slug: string, title = `Story ${slug}`): NewArticle => ({
  url: `https://example.com/${slug}?utm_source=x`,
  urlNormalized: `https://example.com/${slug}`,
  title,
  sourceId: 'mock',
  outlet: 'Example',
  publishedAt: '2026-11-30T10:00:00.000Z',
  snippet: null,
  contentText: 'Text',
  contentStatus: 'full',
  fetchedAt: '2026-12-01T09:00:00.000Z',
});

const result = (tldr: string, label: SentimentLabel = 'neutral'): AnalysisResult => ({
  tldr,
  keyPoints: ['a', 'b', 'c'],
  sentiment: { label, score: 0, rationale: 'Because.' },
  inputTruncated: false,
  llmProvider: 'mock',
  llmModel: 'mock-lexicon-v1',
});

/** Store an article and its analysis, created at minute `minute` of the day. */
async function analyzed(slug: string, analysisResult: AnalysisResult | null, minute: number) {
  const { id } = await repos.articles.upsertByNormalizedUrl(article(slug));
  const createdAt = new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();
  return (await repos.analyses.save({ articleId: id, result: analysisResult, createdAt })).analysis;
}

describe('repositories (PGlite in memory)', () => {
  it('upserts an article by normalized URL, keeping its id', async () => {
    const first = await repos.articles.upsertByNormalizedUrl(article('a'));
    const second = await repos.articles.upsertByNormalizedUrl(article('a', 'New title'));
    expect(second).toEqual({ ...article('a', 'New title'), id: first.id });
    expect(await repos.articles.findByNormalizedUrl('https://example.com/a')).toEqual(second);
    expect(await repos.articles.findByNormalizedUrl('https://example.com/b')).toBeNull();
  });

  it('saves an analysis, replaces one without a result and keeps one with a result', async () => {
    const { id: articleId } = await repos.articles.upsertByNormalizedUrl(article('a'));
    const save = (r: AnalysisResult | null, createdAt: string) =>
      repos.analyses.save({ articleId, result: r, createdAt });

    const empty = await save(null, '2026-12-01T10:00:00.000Z');
    expect(empty).toMatchObject({ created: true, analysis: { result: null } });

    const filled = await save(result('First'), '2026-12-01T10:01:00.000Z');
    expect(filled.created).toBe(true);
    expect(filled.analysis).toMatchObject({ id: empty.analysis.id, result: result('First') });
    expect(filled.analysis.createdAt).toBe('2026-12-01T10:01:00.000Z');

    const kept = await save(result('Second'), '2026-12-01T10:02:00.000Z');
    expect(kept).toEqual({ analysis: filled.analysis, created: false });
    expect(await repos.analyses.getById(empty.analysis.id)).toEqual(filled.analysis);
    expect(await repos.analyses.findByArticleId(articleId)).toEqual(filled.analysis);
    expect(await repos.analyses.getById('not-a-uuid')).toBeNull();
  });

  it('lists newest first with q, sentiment and offset', async () => {
    const solar = await analyzed('solar', result('Solar panels 100% up', 'positive'), 1);
    const paywalled = await analyzed('paywalled', null, 2);
    const storm = await analyzed('storm', result('A storm hits', 'negative'), 3);
    const list = (filter: object, offset = 0, limit = 10) =>
      repos.analyses.list(filter, { offset, limit }).then((rows) => rows.map((a) => a.id));

    expect(await list({})).toEqual([storm.id, paywalled.id, solar.id]);
    expect(await list({}, 1, 1)).toEqual([paywalled.id]);
    expect(await list({ q: 'SOLAR' })).toEqual([solar.id]); // title and tldr
    expect(await list({ q: 'storm hits' })).toEqual([storm.id]); // tldr only
    expect(await list({ q: '100%' })).toEqual([solar.id]); // `%` is matched literally
    expect(await list({ q: 'story_' })).toEqual([]); // so is `_`
    expect(await list({ sentiment: 'negative' })).toEqual([storm.id]);
    expect(await list({ sentiment: 'neutral' })).toEqual([]);
  });

  it('finds analysis ids by normalized URL, skipping analyses without a result', async () => {
    const solar = await analyzed('solar', result('Sunny'), 1);
    await analyzed('paywalled', null, 2);
    const ids = await repos.analyses.findIdsByNormalizedUrls([
      'https://example.com/solar',
      'https://example.com/paywalled',
      'https://example.com/unknown',
    ]);
    expect(ids).toEqual(new Map([['https://example.com/solar', solar.id]]));
    expect(await repos.analyses.findIdsByNormalizedUrls([])).toEqual(new Map());
  });
});

describe('PGlite on disk', () => {
  it('keeps the data after closing and reopening the database', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'news-insight-pglite-'));
    try {
      const first = await createDatabase(undefined, dir);
      const saved = await createRepositories(first.db).articles.upsertByNormalizedUrl(article('a'));
      await first.close();

      const second = await createDatabase(undefined, dir); // the migrations run again: no-op
      const found = await createRepositories(second.db).articles.findByNormalizedUrl(
        'https://example.com/a',
      );
      await second.close();
      expect(found).toEqual(saved);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
