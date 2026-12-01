import {
  type Analysis,
  AnalysisIdParamsSchema,
  AnalyzeRequestSchema,
  type AnalyzeResponse,
  HistoryQuerySchema,
  type HistoryResponse,
} from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';
import { notFound } from '../lib/errors';
import { analyzeArticle } from '../services/analysisService';

export const analysesRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  const { analyses } = deps.repositories;

  app.post('/analyses', async (req): Promise<AnalyzeResponse> => {
    const article = AnalyzeRequestSchema.parse(req.body);
    return analyzeArticle(deps, article);
  });

  app.get('/analyses', async (req): Promise<HistoryResponse> => {
    const { offset, limit, ...filter } = HistoryQuerySchema.parse(req.query);
    // One extra row tells whether there is a next page.
    const rows = await analyses.list(filter, { offset, limit: limit + 1 });
    return {
      items: rows.slice(0, limit),
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  });

  app.get('/analyses/:id', async (req): Promise<Analysis> => {
    const { id } = AnalysisIdParamsSchema.parse(req.params);
    const found = await analyses.getById(id);
    if (!found) throw notFound(`Analysis ${id} not found`);
    return found;
  });
};
