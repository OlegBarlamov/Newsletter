import { timingSafeEqual } from 'node:crypto';
import { RefreshResponseSchema } from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { apiError } from '../lib/errors';

/** Constant-time check of `Authorization: Bearer <secret>`; false when no secret is configured. */
export function isAuthorizedCron(header: string | undefined, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Feed refresh (SPEC §5):
 * - `POST /api/feed/refresh`: the Refresh button. Sources within `REFRESH_COOLDOWN_MIN` are
 *   reported as `skipped`, so repeated clicks are harmless. No request body.
 * - `GET /api/cron/refresh`: Vercel Cron. 401 `UNAUTHORIZED` unless `Authorization` is
 *   `Bearer ${CRON_SECRET}` (always 401 when `CRON_SECRET` is unset); then the same refresh.
 */
export const feedRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  const schema = { response: { 200: RefreshResponseSchema } };

  app.post('/feed/refresh', { schema }, async () => deps.ingestService.refresh());

  app.get('/cron/refresh', { schema }, async (req) => {
    if (!isAuthorizedCron(req.headers.authorization, deps.config.CRON_SECRET)) {
      throw apiError('UNAUTHORIZED', 'Missing or invalid cron credentials.');
    }
    return deps.ingestService.refresh();
  });
};
