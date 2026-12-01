import type { Analysis, AnalyzeResponse, HistoryResponse } from '@news-insight/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppDeps } from '../app';
import { apiError, notFound } from '../lib/errors';
import { isValidSignature } from '../lib/signature';
import { parseAnalyzeRequest, parseHistoryQuery } from '../lib/validate';
import { analyzeArticle } from '../services/analysisService';

export const analysesRoutes: FastifyPluginAsync<AppDeps> = async (app, deps) => {
  const { analyses } = deps.repositories;

  app.post('/analyses', async (req): Promise<AnalyzeResponse> => {
    const { signature, ...article } = parseAnalyzeRequest(req.body);
    // Only articles that search returned, unchanged, can be analyzed.
    if (!isValidSignature(deps.config.ARTICLE_SIGNING_SECRET, article, signature)) {
      throw apiError('INVALID_SIGNATURE', 'This article could not be verified. Search again.');
    }
    return analyzeArticle(deps, article);
  });

  app.get('/analyses', async (req): Promise<HistoryResponse> => {
    const { offset, limit, ...filter } = parseHistoryQuery(req.query);
    // One extra row tells whether there is a next page.
    const rows = await analyses.list(filter, { offset, limit: limit + 1 });
    return {
      items: rows.slice(0, limit),
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  });

  app.get<{ Params: { id: string } }>('/analyses/:id', async (req): Promise<Analysis> => {
    const { id } = req.params;
    const found = await analyses.getById(id);
    if (!found) throw notFound(`Analysis ${id} not found`);
    return found;
  });
};
