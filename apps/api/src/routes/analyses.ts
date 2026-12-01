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
import { analyzeArticle } from '../services/analysisService';

export const analysesRoutes: FastifyPluginAsyncZod<AppDeps> = async (app, deps) => {
  const { analyses } = deps.repositories;

  app.post(
    '/analyses',
    { schema: { body: AnalyzeRequestSchema, response: { 200: AnalyzeResponseSchema } } },
    async (req) => analyzeArticle(deps, req.body),
  );

  app.get(
    '/analyses',
    { schema: { querystring: HistoryQuerySchema, response: { 200: HistoryResponseSchema } } },
    async (req) => {
      const { offset, limit, ...filter } = req.query;
      // One extra row tells whether there is a next page.
      const rows = await analyses.list(filter, { offset, limit: limit + 1 });
      return {
        items: rows.slice(0, limit),
        nextOffset: rows.length > limit ? offset + limit : null,
      };
    },
  );

  app.get(
    '/analyses/:id',
    { schema: { params: AnalysisIdParamsSchema, response: { 200: AnalysisSchema } } },
    async (req) => {
      const found = await analyses.getById(req.params.id);
      if (!found) throw notFound(`Analysis ${req.params.id} not found`);
      return found;
    },
  );
};
