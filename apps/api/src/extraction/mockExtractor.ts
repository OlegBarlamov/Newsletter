import type { ArticleRef } from '@news-insight/shared';
import type { ContentExtractor, ExtractedContent } from './types';

/**
 * Deterministic stand-in for fetching the page (`EXTRACTOR=mock`); never touches the network.
 * - no snippet: `failed`, as if the page could not be read
 * - `/paywall/` in the URL path: `paywalled`, the snippet only
 * - otherwise: `full`, a synthetic body built from the title and snippet
 */
export class MockExtractor implements ContentExtractor {
  /** `minChars` = `MIN_FULLTEXT_CHARS`, so the synthetic body counts as full text. */
  constructor(private readonly minChars: number) {}

  async extract({ url, title, snippet }: ArticleRef): Promise<ExtractedContent> {
    const text = snippet?.trim();
    if (!text) return { text: '', status: 'failed' };
    if (new URL(url).pathname.includes('/paywall/')) return { text, status: 'paywalled' };

    const paragraphs = [text];
    for (let n = 1; paragraphs.join('\n\n').length < this.minChars; n++) {
      paragraphs.push(
        `Part ${n} of "${title}". Reporters spoke to residents, officials and experts. ` +
          'This paragraph is synthetic body text from the mock extractor.',
      );
    }
    return { text: paragraphs.join('\n\n'), status: 'full' };
  }
}
