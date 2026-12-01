import type {
  AnalysisOutput,
  AnalysisResult,
  AnalyzeResponse,
  ArticleRef,
} from '@news-insight/shared';
import type { AppDeps } from '../app';
import { apiError } from '../lib/errors';
import { normalizeUrl } from '../lib/url';
import { parseAnalysisOutput } from '../lib/validate';

/**
 * The analyze flow:
 * 1. A stored analysis with a result for the same normalized URL is returned as is (`cached`).
 * 2. Extract the article text.
 * 3. Only when the full text is available: cap it, ask the LLM and check its output. A paywalled,
 *    partial or unreadable article is stored with `result: null` and the LLM is not called, so the
 *    UI can say why there is no summary. Analyzing it again later tries once more.
 * 4. Save the article, then the analysis. Nothing is saved when the LLM step fails.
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
  if (stored?.result) return { analysis: stored, cached: true };

  const content = await extractor.extract(article);
  const maxChars = config.LLM_MAX_INPUT_CHARS;
  const text = content.text.slice(0, maxChars);

  let result: AnalysisResult | null = null;
  if (content.status === 'full') {
    const raw = await llm.analyze({ url: article.url, title: article.title, text });
    // Clients check already; this keeps a misbehaving one from storing a broken analysis.
    let output: AnalysisOutput;
    try {
      output = parseAnalysisOutput(raw);
    } catch {
      throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
    }
    result = {
      ...output,
      inputTruncated: content.text.length > maxChars,
      llmProvider: llm.provider,
      llmModel: llm.model,
    };
  }

  const now = new Date().toISOString();
  const saved = await articles.upsertByNormalizedUrl({
    ...article,
    urlNormalized,
    contentText: text,
    contentStatus: content.status,
    fetchedAt: now,
  });
  // If a concurrent request stored a result first, `save` returns that one (`created: false`).
  const { analysis, created } = await analyses.save({
    articleId: saved.id,
    result,
    createdAt: now,
  });
  return { analysis, cached: !created };
}
