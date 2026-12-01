import type { ArticleRef } from '@news-insight/shared';
import { apiError } from '../lib/errors';
import { MOCK_LLM_SCENARIOS, mockLlmMarker } from '../llm/mockLlmClient';
import type { ContentExtractor, ExtractedContent } from './types';

/** Length of the `/longread/` text: more than the default `LLM_MAX_INPUT_CHARS` (24,000). */
export const MOCK_LONGREAD_CHARS = 30_000;

/**
 * Deterministic stand-in for fetching the page (`EXTRACTOR=mock`); never touches the network.
 * The content status comes from the article and its URL path:
 * - no snippet and no full text (or a paywall and no snippet): 422 `NO_CONTENT`
 * - `/paywall/`: `paywalled`, the snippet only (never the full text)
 * - `/longread/`: `full`, a long text that is truncated before the LLM
 * - `fullText` given by the source: `full`
 * - otherwise: `partial`, the snippet only
 *
 * `/llm-quota/`, `/llm-timeout/` and `/llm-invalid/` add a marker that makes `MockLlmClient` fail.
 */
export class MockExtractor implements ContentExtractor {
  async extract(article: ArticleRef): Promise<ExtractedContent> {
    const snippet = article.snippet?.trim() ?? '';
    const fullText = article.fullText?.trim() ?? '';
    const path = new URL(article.url).pathname;
    const content = contentFor(path, article.title, snippet, fullText);
    if (!content.text) {
      throw apiError('NO_CONTENT', 'No usable article content could be extracted.');
    }
    const scenario = MOCK_LLM_SCENARIOS.find((s) => path.includes(`/llm-${s}/`));
    return scenario ? { ...content, text: `${mockLlmMarker(scenario)} ${content.text}` } : content;
  }
}

function contentFor(
  path: string,
  title: string,
  snippet: string,
  fullText: string,
): ExtractedContent {
  if (!snippet && !fullText) return { text: '', status: 'failed' };
  if (path.includes('/paywall/')) return { text: snippet, status: 'paywalled' };
  if (path.includes('/longread/')) return { text: longText(title, snippet), status: 'full' };
  if (fullText) return { text: fullText, status: 'full' };
  return { text: snippet, status: 'partial' };
}

function longText(title: string, snippet: string): string {
  const paragraphs = [`${title}. ${snippet}`];
  for (let n = 1; paragraphs.join('\n\n').length < MOCK_LONGREAD_CHARS; n++) {
    paragraphs.push(
      `Part ${n}. Reporters spoke to residents, officials and experts about the story. ` +
        'Each section of this long read adds background, figures and first-hand accounts. ' +
        'This is fixture text from the mock extractor, long enough to be truncated.',
    );
  }
  return paragraphs.join('\n\n');
}
