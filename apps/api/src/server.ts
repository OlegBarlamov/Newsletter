import { buildApp } from './app';
import { loadConfig } from './config';
import { MockSearchService } from './services/mock/mockSearchService';
import type { SearchService } from './services/searchService';
import { SourceAggregator } from './sources/aggregator';
import { loadSourcesConfig } from './sources/config';
import { createSourceRegistry } from './sources/registry';

const config = loadConfig();

// Real sources from config/sources.json, or offline fixtures with MOCK_SOURCES=true.
let searchService: SearchService;
let sourceWarnings: string[] = [];
if (config.MOCK_SOURCES) {
  searchService = new MockSearchService();
} else {
  const sourcesConfig = loadSourcesConfig({ path: config.SOURCES_CONFIG });
  sourceWarnings = sourcesConfig.warnings;
  searchService = new SourceAggregator(createSourceRegistry(sourcesConfig), sourcesConfig.search, {
    onUnexpectedError: (sourceId, err) => app.log.warn({ err, sourceId }, 'News source failed'),
  });
}

const app = await buildApp({
  logger: { level: 'info' },
  searchMaxAgeDays: config.SEARCH_MAX_AGE_DAYS,
  searchService,
});
app.log.info(config.MOCK_SOURCES ? 'Using mock news sources' : 'Using news sources from config');
for (const warning of sourceWarnings) app.log.warn(warning);

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  process.exit(0);
};
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: config.PORT, host: config.HOST });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
