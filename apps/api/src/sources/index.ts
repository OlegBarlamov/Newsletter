import type { Config } from '../config';
import { FixtureSource } from './fixture/fixtureSource';
import type { NewsSource } from './types';

/** The one configured news provider (`NEWS_SOURCE`). */
export function createNewsSource(config: Config): NewsSource {
  switch (config.NEWS_SOURCE) {
    case 'mock':
      return new FixtureSource(config.MOCK_LATENCY_MS);
    case 'gnews':
      throw new Error('GNews adapter not wired yet');
  }
}
