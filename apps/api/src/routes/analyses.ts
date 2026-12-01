import {
  AnalysisIdParamsSchema,
  AnalysisSchema,
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  HistoryQuerySchema,
  HistoryResponseSchema,
} from '@news-insight/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { AppDeps } from '../app';
import { notFound } from '../lib/errors';
import { decodeKeysetCursor, encodeKeysetCursor } from '../repositories/keysetCursor';
import { toAnalysis } from '../repositories/mappers';

export const analysesRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  const { analyses } = deps.repositories;

  app.post(
    '/analyses',
    { schema: { body: AnalyzeRequestSchema, response: { 200: AnalyzeResponseSchema } } },
    async (req) => deps.analysisService.analyze(req.body),
  );

  app.get(
    '/analyses',
    { schema: { querystring: HistoryQuerySchema, response: { 200: HistoryResponseSchema } } },
    async (req) => {
      const { cursor, limit, ...filter } = req.query;
      const page = await analyses.list(filter, { limit, after: decodeKeysetCursor(cursor) });
      return { items: page.items.map(toAnalysis), nextCursor: encodeKeysetCursor(page.next) };
    },
  );

  app.get(
    '/analyses/:id',
    { schema: { params: AnalysisIdParamsSchema, response: { 200: AnalysisSchema } } },
    async (req) => {
      const found = await analyses.getById(req.params.id);
      if (!found) throw notFound(`Analysis ${req.params.id} not found`);
      return toAnalysis(found);
    },
  );
};
