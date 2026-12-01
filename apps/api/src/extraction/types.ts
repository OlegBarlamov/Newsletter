import type { ArticleRef, ContentStatus } from '@news-insight/shared';

export interface ExtractedContent {
  /** The best available text: the full article, or the snippet as a fallback. Not yet capped. */
  text: string;
  /** `full`, or `partial` / `paywalled` when it fell back to the snippet. */
  status: ContentStatus;
}

/**
 * Get the article text to analyze (SPEC §2 "Full text"). Throws `ApiError` 422 `NO_CONTENT`
 * when there is no usable text at all (no page text and no snippet). Never circumvents paywalls.
 */
export interface ContentExtractor {
  extract(article: ArticleRef, signal?: AbortSignal): Promise<ExtractedContent>;
}
