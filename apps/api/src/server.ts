import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { loadConfig } from './config';

// The built web app (`npm run build`). In development Vite serves it instead, so it may be missing.
const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
const webDistDir = existsSync(webDist) ? webDist : undefined;

const config = loadConfig();
const app = await buildApp({ config, logger: { level: 'info' }, webDistDir });
app.log.info(
  { llm: config.LLM_PROVIDER, extractor: config.EXTRACTOR, newsSource: config.NEWS_SOURCE },
  'Configuration',
);
app.log.info(
  webDistDir ? `Serving the web app from ${webDistDir}` : 'Not serving the web app (not built)',
);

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
