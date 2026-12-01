import type { Config } from '../config';
import { CachedNewsSource } from './cachedSource';
import { FixtureSource } from './fixture/fixtureSource';
import { GNewsSource } from './gnews/gnewsSource';
import type { NewsSource } from './types';

/** The one configured news provider (`NEWS_SOURCE`), with Top stories cached when enabled. */
export function createNewsSource(config: Config): NewsSource {
  const source = createRawSource(config);
  const ttlMin = config.HEADLINES_CACHE_TTL_MIN;
  return ttlMin > 0 ? new CachedNewsSource(source, ttlMin * 60_000) : source;
}

function createRawSource(config: Config): NewsSource {
  switch (config.NEWS_SOURCE) {
    case 'mock':
      return new FixtureSource(config.MOCK_LATENCY_MS);
    case 'gnews':
      // config.ts requires GNEWS_API_KEY when NEWS_SOURCE=gnews.
      return new GNewsSource({ apiKey: config.GNEWS_API_KEY! });
  }
}
