import type { ArticleRef, ContentStatus } from '@news-insight/shared';

export interface ExtractedContent {
  /** The article text, not yet capped. Only `full` text is sent to the LLM. */
  text: string;
  /** `full`; `partial` (only a short text); `paywalled`; or `failed` (the page could not be read). */
  status: ContentStatus;
}

/** Get the article text. Never throws for an unreadable page (that is `failed`); never circumvents paywalls. */
export interface ContentExtractor {
  extract(article: ArticleRef, signal?: AbortSignal): Promise<ExtractedContent>;
}
