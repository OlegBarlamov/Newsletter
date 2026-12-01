import {
  AddToReadingListRequestSchema,
  AddToReadingListResponseSchema,
  ReadingListIdParamsSchema,
  ReadingListQuerySchema,
  ReadingListResponseSchema,
} from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { notFound } from '../lib/errors';
import { normalizeUrl } from '../lib/url';
import { decodeKeysetCursor, encodeKeysetCursor } from '../repositories/keysetCursor';
import { toNewReadingListEntry, toReadingListItem } from '../repositories/mappers';
import type { ReadingListRecord } from '../repositories/types';

export const readingListRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  const { analyses, readingList } = deps.repositories;

  /** Map to API items, attaching `analysisId` to entries whose article has been analyzed. */
  const toItems = async (records: ReadingListRecord[]) => {
    const ids = await analyses.findIdsByNormalizedUrls(records.map((r) => r.urlNormalized));
    return records.map((r) => toReadingListItem(r, ids.get(r.urlNormalized)));
  };

  app.get(
    '/reading-list',
    {
      schema: { querystring: ReadingListQuerySchema, response: { 200: ReadingListResponseSchema } },
    },
    async (req) => {
      const [page, total] = await Promise.all([
        readingList.list({ limit: req.query.limit, after: decodeKeysetCursor(req.query.cursor) }),
        readingList.count(),
      ]);
      return {
        items: await toItems(page.items),
        nextCursor: encodeKeysetCursor(page.next),
        total,
      };
    },
  );

  app.put(
    '/reading-list',
    {
      schema: {
        body: AddToReadingListRequestSchema,
        response: { 200: AddToReadingListResponseSchema, 201: AddToReadingListResponseSchema },
      },
    },
    async (req, reply) => {
      const { fullText: _omit, ...snapshot } = req.body;
      const { record, created } = await readingList.add(
        toNewReadingListEntry(snapshot, {
          urlNormalized: normalizeUrl(snapshot.url),
          addedAt: new Date().toISOString(),
        }),
      );
      const [item] = await toItems([record]);
      return reply.code(created ? 201 : 200).send({ item: item!, created });
    },
  );

  app.delete(
    '/reading-list/:id',
    { schema: { params: ReadingListIdParamsSchema } },
    async (req, reply) => {
      const removed = await readingList.remove(req.params.id);
      if (!removed) throw notFound(`To Read item ${req.params.id} not found`);
      return reply.code(204).send();
    },
  );
};
