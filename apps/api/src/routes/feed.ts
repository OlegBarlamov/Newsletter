import { RefreshResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { notImplemented } from '../lib/errors';

/**
 * Feed refresh (SPEC §5). Stubs returning 501 until M-API implements them:
 * - `POST /api/feed/refresh`: the Refresh button; `ingestService.refresh()` with the cooldown.
 * - `GET /api/cron/refresh`: Vercel Cron; 401 `UNAUTHORIZED` unless `Authorization` is
 *   `Bearer ${CRON_SECRET}` (always 401 when `CRON_SECRET` is unset); then `refresh()`.
 */
export const feedRoutes: FastifyPluginAsyncZod<AppDeps> = async (app) => {
  const schema = { response: { 200: RefreshResponseSchema } };

  app.post('/feed/refresh', { schema }, async () => {
    throw notImplemented('POST /api/feed/refresh');
  });

  app.get('/cron/refresh', { schema }, async () => {
    throw notImplemented('GET /api/cron/refresh');
  });
};
