import { buildApp } from './app';
import { compose } from './compose';
import { loadConfig } from './config';

const config = loadConfig();

const { warnings, ...deps } = await compose(config, {
  onSourceError: (sourceId, err) => app.log.warn({ err, sourceId }, 'News source failed'),
});
const app = await buildApp({ ...deps, logger: { level: 'info' } });
app.log.info(
  {
    llm: config.LLM_PROVIDER,
    extractor: config.EXTRACTOR,
    mockSources: config.MOCK_SOURCES,
  },
  'Configuration',
);
for (const warning of warnings) app.log.warn(warning);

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
