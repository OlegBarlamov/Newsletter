import type { AnalysisOutput, AnalyzeResponse, ArticleRef } from '@news-insight/shared';
import type { AppDeps } from '../app';
import { apiError } from '../lib/errors';
import { normalizeUrl } from '../lib/url';
import { parseAnalysisOutput } from '../lib/validate';

/**
 * The analyze flow: stored result for the normalized URL → extract the content (422 when there is
 * none) → cap the input → LLM → validate → save the article, then its analysis. Nothing is saved
 * when a step fails. If a concurrent request saved an analysis first, that one is returned with
 * `cached: true`.
 */
export async function analyzeArticle(
  deps: Pick<AppDeps, 'config' | 'repositories' | 'extractor' | 'llm'>,
  article: ArticleRef,
): Promise<AnalyzeResponse> {
  const { config, extractor, llm } = deps;
  const { articles, analyses } = deps.repositories;
  const urlNormalized = normalizeUrl(article.url);

  const existing = await articles.findByNormalizedUrl(urlNormalized);
  const stored = existing && (await analyses.findByArticleId(existing.id));
  if (stored) return { analysis: stored, cached: true };

  const content = await extractor.extract(article);
  const maxChars = config.LLM_MAX_INPUT_CHARS;
  const inputTruncated = content.text.length > maxChars;
  const text = content.text.slice(0, maxChars);

  const raw = await llm.analyze({
    url: article.url,
    title: article.title,
    text,
    contentStatus: content.status,
  });
  // Clients validate already; this keeps a misbehaving one from storing a broken analysis.
  let output: AnalysisOutput;
  try {
    output = parseAnalysisOutput(raw);
  } catch {
    throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
  }

  const now = new Date().toISOString();
  const saved = await articles.upsertByNormalizedUrl({
    ...article,
    urlNormalized,
    contentText: text,
    contentStatus: content.status,
    fetchedAt: now,
  });
  const { analysis, created } = await analyses.insertIfAbsent({
    articleId: saved.id,
    tldr: output.tldr,
    keyPoints: output.keyPoints,
    sentimentLabel: output.sentiment.label,
    sentimentScore: output.sentiment.score,
    sentimentRationale: output.sentiment.rationale,
    inputTruncated,
    llmProvider: llm.provider,
    llmModel: llm.model,
    createdAt: now,
  });
  return { analysis, cached: !created };
}
