import type { ArticleRef } from '@news-insight/shared';
import {
  type NewsSource,
  type SourceCapabilities,
  type SourceContext,
  type SourceQuery,
  SourceError,
} from '../types';
import {
  FEED_ARTICLES,
  type FixtureArticle,
  FULLTEXT_ARTICLES,
  fullTextFor,
  GNEWS_ARTICLES,
  WIRE_ARTICLES,
} from './fixtures';

export interface FixtureSourceSpec {
  id: string;
  name: string;
  capabilities: SourceCapabilities;
  articles: FixtureArticle[];
  /** Attach `fullText` to every article (a full-text API). */
  withFullText?: boolean;
  /** When set, every latest-feed fetch fails with this message (the failing Refresh source). */
  latestError?: string;
  /** A keyword search whose text contains `term` fails with `message`. */
  searchError?: { term: string; message: string };
}

const HOUR_MS = 3_600_000;

/** Fixture timestamps are anchored to the current minute, so app instances agree on them. */
const anchor = (now: Date) => Math.floor(now.getTime() / 60_000) * 60_000;

const termsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * An offline `NewsSource` over fixture articles. The latest feed returns the `feed` and
 * `breaking` articles; a keyword search matches the `feed` and `archive` articles (every term must
 * appear in the title or snippet, case-insensitive). Deterministic failures are configured per
 * source (`latestError`, `searchError`).
 */
export class FixtureSource implements NewsSource {
  readonly type = 'fixture';
  readonly id: string;
  readonly name: string;
  readonly capabilities: SourceCapabilities;

  constructor(
    private readonly spec: FixtureSourceSpec,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.id = spec.id;
    this.name = spec.name;
    this.capabilities = spec.capabilities;
  }

  async fetch({ text, limit }: SourceQuery, _ctx?: SourceContext): Promise<ArticleRef[]> {
    const terms = termsOf(text);
    if (terms.length === 0) {
      if (this.spec.latestError) throw new SourceError(this.spec.latestError);
      return this.build((a) => a.availability !== 'archive').slice(0, limit);
    }
    const { searchError } = this.spec;
    if (searchError && terms.some((t) => t.includes(searchError.term))) {
      throw new SourceError(searchError.message);
    }
    return this.build((a) => {
      if (a.availability === 'breaking') return false;
      const haystack = `${a.title} ${a.snippet ?? ''}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    }).slice(0, limit);
  }

  /** The articles that are already ingested when the app starts (`availability: 'feed'`). */
  initialArticles(): ArticleRef[] {
    return this.build((a) => a.availability === 'feed');
  }

  private build(include: (a: FixtureArticle) => boolean): ArticleRef[] {
    const at = anchor(this.now());
    return this.spec.articles.filter(include).map((a) => ({
      url: `https://example.com/${a.path}`,
      title: a.title,
      sourceId: this.id,
      outlet: a.outlet,
      publishedAt: new Date(at - Math.round(a.hoursAgo * HOUR_MS)).toISOString(),
      snippet: a.snippet,
      ...(this.spec.withFullText && { fullText: fullTextFor(a) }),
    }));
  }
}

export const FIXTURE_SPECS: FixtureSourceSpec[] = [
  {
    id: 'mock-wire',
    name: 'Mock Newswire',
    capabilities: { search: true, latest: true },
    articles: WIRE_ARTICLES,
  },
  {
    id: 'mock-fulltext',
    name: 'Mock Full-Text API',
    capabilities: { search: true, latest: true },
    articles: FULLTEXT_ARTICLES,
    withFullText: true,
  },
  {
    id: 'mock-feed',
    name: 'Mock RSS Feed',
    capabilities: { search: true, latest: true },
    articles: FEED_ARTICLES,
    latestError: 'Mock RSS Feed timed out after 8s (simulated failure)',
    searchError: {
      term: 'fail',
      message: 'Mock RSS Feed timed out after 8s (simulated failure)',
    },
  },
  {
    id: 'mock-gnews',
    name: 'Mock GNews',
    capabilities: { search: true, latest: true },
    articles: GNEWS_ARTICLES,
    searchError: { term: 'quota', message: 'GNews daily limit reached' },
  },
];

/** The offline sources used when `MOCK_SOURCES=true`. */
export function createFixtureSources(deps: { now?: () => Date } = {}): FixtureSource[] {
  return FIXTURE_SPECS.map((spec) => new FixtureSource(spec, deps.now));
}
