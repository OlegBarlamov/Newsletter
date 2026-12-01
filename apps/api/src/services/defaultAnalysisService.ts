import { AnalysisOutputSchema, type AnalyzeResponse, type ArticleRef } from '@news-insight/shared';
import type { ContentExtractor } from '../extraction/types';
import { apiError } from '../lib/errors';
import { normalizeUrl } from '../lib/url';
import type { LlmClient } from '../llm/types';
import type { Repositories } from '../repositories/types';
import { type AnalysisService, findCachedAnalysis, saveAnalysis } from './analysisService';

export interface DefaultAnalysisOptions {
  /** `LLM_MAX_INPUT_CHARS`: longer text is cut before the LLM and the analysis marked truncated. */
  maxInputChars: number;
  now?: () => Date;
}

/**
 * The analyze flow (SPEC §3), independent of which extractor and LLM are configured:
 * normalize the URL → return the stored analysis if there is one → extract the content (sets
 * `full` / `partial` / `paywalled`, or 422) → cap the input → LLM (502 / 503 / 504 on failure)
 * → save the article and analysis in one transaction. Nothing is saved when a step fails.
 */
export class DefaultAnalysisService implements AnalysisService {
  readonly llm: { provider: string; model: string };
  private readonly now: () => Date;

  constructor(
    private readonly repositories: Repositories,
    private readonly extractor: ContentExtractor,
    private readonly client: LlmClient,
    private readonly options: DefaultAnalysisOptions,
  ) {
    this.llm = { provider: client.provider, model: client.model };
    this.now = options.now ?? (() => new Date());
  }

  async analyze(article: ArticleRef): Promise<AnalyzeResponse> {
    const urlNormalized = normalizeUrl(article.url);
    const stored = await findCachedAnalysis(this.repositories, urlNormalized);
    if (stored) return { analysis: stored, cached: true };

    const content = await this.extractor.extract(article);
    const inputTruncated = content.text.length > this.options.maxInputChars;
    const text = inputTruncated ? content.text.slice(0, this.options.maxInputChars) : content.text;

    const raw = await this.client.analyze({
      title: article.title,
      text,
      contentStatus: content.status,
    });
    // Clients validate already; this keeps a misbehaving one from storing a broken analysis.
    const output = AnalysisOutputSchema.safeParse(raw);
    if (!output.success) {
      throw apiError('LLM_INVALID_OUTPUT', 'The AI provider returned an invalid analysis.');
    }

    const { fullText: _fullText, ...snapshot } = article;
    return saveAnalysis(this.repositories, {
      article: snapshot,
      urlNormalized,
      contentText: text,
      contentStatus: content.status,
      inputTruncated,
      output: output.data,
      llm: this.llm,
      at: this.now(),
    });
  }
}
