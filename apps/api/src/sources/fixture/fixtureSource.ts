import type { ArticleRef } from '@news-insight/shared';
import { delay } from '../../lib/delay';
import { type NewsSource, type SourceRequest, SourceError } from '../types';

interface FixtureArticle {
  /** Path on example.com. `/paywall/` and `/llm-error/` trigger mock scenarios. */
  path: string;
  outlet: string;
  hoursAgo: number;
  title: string;
  /** `null` = no snippet: the mock extractor treats the page as unreadable (`failed`). */
  snippet: string | null;
}

const HERALD = 'Northwind Herald';
const LEDGER = 'The Example Ledger';
const TECH = 'Example Tech Review';

/** Newest first. The URL scenarios are all among the top 10 headlines. */
const ARTICLES: FixtureArticle[] = [
  {
    path: 'herald/solar-library',
    outlet: HERALD,
    hoursAgo: 1,
    title: 'Riverton opens its first solar-powered public library',
    snippet:
      'The new library runs entirely on rooftop solar panels and was praised by residents as a success. Officials expect energy savings to boost the culture budget.',
  },
  {
    path: 'paywall/ledger/central-bank-rates',
    outlet: LEDGER,
    hoursAgo: 2,
    title: 'Central bank holds interest rates steady, signals patience',
    snippet:
      'The central bank left its benchmark rate unchanged at 3.5 percent and said it would review the data at its next meeting.',
  },
  {
    path: 'tech/chipmaker-layoffs',
    outlet: TECH,
    hoursAgo: 3,
    title: 'Chipmaker announces layoffs as demand decline deepens',
    snippet:
      'The company will cut 8 percent of its workforce. Analysts warn the crisis in consumer electronics could last another year.',
  },
  {
    path: 'herald/underdogs-win-final',
    outlet: HERALD,
    hoursAgo: 4,
    title: 'Underdogs win the regional football final in extra time',
    snippet: null,
  },
  {
    path: 'llm-error/ledger/council-budget',
    outlet: LEDGER,
    hoursAgo: 5,
    title: 'Council agrees budget with extra money for parks',
    snippet:
      'Councillors approved the budget after a long debate. Park maintenance and street lighting get more funding next year.',
  },
  {
    path: 'tech/battery-breakthrough',
    outlet: TECH,
    hoursAgo: 7,
    title: 'Researchers report a breakthrough in solid-state batteries',
    snippet:
      'A new electrolyte could improve range and charging times. The team hopes to start pilot production within two years.',
  },
  {
    path: 'herald/storm-damage',
    outlet: HERALD,
    hoursAgo: 9,
    title: 'Storm causes damage across the coast, delays ferry services',
    snippet:
      'Strong winds brought down trees and power lines. Ferry operators warn of a backlog of cancelled crossings.',
  },
  {
    path: 'ledger/retail-sales',
    outlet: LEDGER,
    hoursAgo: 12,
    title: 'Retail sales rose in November despite cost-of-living concern',
    snippet:
      'Shoppers spent more on gifts and groceries, but retailers say margins remain under pressure from higher energy bills.',
  },
  {
    path: 'tech/data-breach',
    outlet: TECH,
    hoursAgo: 15,
    title: 'Streaming service confirms data breach affecting millions',
    snippet:
      'Attackers accessed email addresses and viewing histories. The company says no payment details were exposed.',
  },
  {
    path: 'herald/hospital-wait-times',
    outlet: HERALD,
    hoursAgo: 20,
    title: 'Hospital wait times fall for third month in a row',
    snippet:
      'Health officials credit extra weekend clinics for the improvement, though staff shortages remain a concern.',
  },
  {
    path: 'ledger/airline-profits',
    outlet: LEDGER,
    hoursAgo: 26,
    title: 'Airline reports record profits after summer travel boom',
    snippet:
      'Passenger numbers returned to pre-pandemic levels and the airline expects further growth.',
  },
  {
    path: 'tech/open-source-ai',
    outlet: TECH,
    hoursAgo: 31,
    title: 'Open-source AI model released for local devices',
    snippet:
      'The model runs on a laptop without a network connection. Developers can download the weights today.',
  },
  {
    path: 'herald/drought-farming',
    outlet: HERALD,
    hoursAgo: 40,
    title: 'How drought is reshaping farming in the valley',
    snippet:
      'Farmers face a third year of drought. Some report crop losses, while others see gains from new irrigation techniques.',
  },
  {
    path: 'ledger/housing-market',
    outlet: LEDGER,
    hoursAgo: 52,
    title: 'Housing market cools as mortgage rates stay high',
    snippet:
      'Prices were flat for the second quarter. Estate agents report fewer first-time buyers.',
  },
  {
    path: 'tech/solar-panel-recycling',
    outlet: TECH,
    hoursAgo: 70,
    title: 'Start-up opens a plant to recycle old solar panels',
    snippet:
      'The plant recovers silver and silicon from used panels. Investors praised the project as a win for the circular economy.',
  },
];

const HOUR_MS = 3_600_000;

/**
 * Offline `NewsSource` over the fixtures above (`NEWS_SOURCE=mock`). A search containing `fail`
 * fails like an unavailable provider would.
 */
export class FixtureSource implements NewsSource {
  readonly id = 'mock';
  readonly name = 'Mock News';

  constructor(private readonly latencyMs = 0) {}

  async latest({ limit, before }: SourceRequest): Promise<ArticleRef[]> {
    await delay(this.latencyMs);
    return this.page(ARTICLES, limit, before);
  }

  async search(query: string, { limit, before }: SourceRequest): Promise<ArticleRef[]> {
    await delay(this.latencyMs);
    const q = query.toLowerCase();
    if (q.includes('fail')) throw new SourceError('Mock News is unavailable (simulated failure)');
    const matches = ARTICLES.filter((a) =>
      `${a.title} ${a.snippet ?? ''}`.toLowerCase().includes(q),
    );
    return this.page(matches, limit, before);
  }

  /** `ARTICLES` is newest first, so a page is the first `limit` articles older than `before`. */
  private page(articles: FixtureArticle[], limit: number, before?: string): ArticleRef[] {
    return articles
      .map((a) => this.toRef(a))
      .filter((a) => !before || (a.publishedAt !== null && a.publishedAt < before))
      .slice(0, limit);
  }

  private toRef(a: FixtureArticle): ArticleRef {
    return {
      url: `https://example.com/${a.path}`,
      title: a.title,
      sourceId: this.id,
      outlet: a.outlet,
      publishedAt: new Date(Date.now() - a.hoursAgo * HOUR_MS).toISOString(),
      snippet: a.snippet,
    };
  }
}
