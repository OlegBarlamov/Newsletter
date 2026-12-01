import type {
  Analysis,
  AnalysisOutput,
  AnalyzeResponse,
  ArticleRef,
  ArticleSnapshot,
  ContentStatus,
} from '@news-insight/shared';
import { toAnalysis, toNewAnalysis, toNewArticle } from '../repositories/mappers';
import type { Repositories, RepositorySet } from '../repositories/types';

/** Analyze an article on demand: stored result -> extract -> LLM -> save (SPEC §3). */
export interface AnalysisService {
  /** Provider/model used for new analyses (reported by /api/health). */
  readonly llm: { provider: string; model: string };
  analyze(article: ArticleRef): Promise<AnalyzeResponse>;
}

/** The stored analysis for a normalized URL, if any (the SPEC §3 stored-result check). */
export async function findCachedAnalysis(
  repos: RepositorySet,
  urlNormalized: string,
): Promise<Analysis | null> {
  const article = await repos.articles.findByNormalizedUrl(urlNormalized);
  const analysis = article && (await repos.analyses.findByArticleId(article.id));
  return article && analysis ? toAnalysis({ analysis, article }) : null;
}

export interface AnalysisToSave {
  article: ArticleSnapshot;
  urlNormalized: string;
  contentText: string;
  contentStatus: ContentStatus;
  inputTruncated: boolean;
  output: AnalysisOutput;
  llm: { provider: string; model: string };
  /** Used as both `fetchedAt` and `createdAt`. */
  at: Date;
}

/**
 * Upsert the article and insert its analysis in one transaction. If an analysis for the URL
 * already exists (e.g. a concurrent request won), it is returned with `cached: true` and the
 * stored article is left untouched.
 */
export function saveAnalysis(repos: Repositories, input: AnalysisToSave): Promise<AnalyzeResponse> {
  return repos.transaction(async (tx) => {
    const cached = await findCachedAnalysis(tx, input.urlNormalized);
    if (cached) return { analysis: cached, cached: true };

    const at = input.at.toISOString();
    const article = await tx.articles.upsertByNormalizedUrl(
      toNewArticle(input.article, {
        urlNormalized: input.urlNormalized,
        contentText: input.contentText,
        contentStatus: input.contentStatus,
        fetchedAt: at,
      }),
    );
    const { record, created } = await tx.analyses.insertIfAbsent(
      toNewAnalysis(input.output, {
        articleId: article.id,
        inputTruncated: input.inputTruncated,
        llmProvider: input.llm.provider,
        llmModel: input.llm.model,
        createdAt: at,
      }),
    );
    return { analysis: toAnalysis({ analysis: record, article }), cached: !created };
  });
}
