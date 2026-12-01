import { Readability } from '@mozilla/readability';
import type { ArticleRef } from '@news-insight/shared';
import { JSDOM } from 'jsdom';
import { apiError } from '../lib/errors';
import { safeFetchHtml } from './safeFetch';
import type { ContentExtractor, ExtractedContent } from './types';

/** Block elements that start a new paragraph in the plain text. */
const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, tr, br';
/** Unicode paragraph separator: a temporary marker that never appears in page text. */
const PARAGRAPH = '\u2029';

export interface ReadabilityExtractorOptions {
  /** `MIN_FULLTEXT_CHARS`: shorter extracted text counts as partial. */
  minFullTextChars: number;
  /** Injectable for tests. */
  fetchHtml?: typeof safeFetchHtml;
}

/**
 * Real extractor (`EXTRACTOR=readability`): download the page with `safeFetchHtml` and pull the
 * main text out with Readability. Page scripts never run (jsdom's defaults: no scripts, no
 * subresources). Paywalled pages (401/402/403 or JSON-LD `isAccessibleForFree: false`) get the
 * snippet only; any fetch or parse failure falls back to the snippet as `partial`.
 */
export class ReadabilityExtractor implements ContentExtractor {
  private readonly minChars: number;
  private readonly fetchHtml: typeof safeFetchHtml;

  constructor({ minFullTextChars, fetchHtml = safeFetchHtml }: ReadabilityExtractorOptions) {
    this.minChars = minFullTextChars;
    this.fetchHtml = fetchHtml;
  }

  async extract({ url, snippet }: ArticleRef, signal?: AbortSignal): Promise<ExtractedContent> {
    const fallback = snippet?.trim() ?? '';
    const page = await this.readPage(url, signal).catch(() => undefined);
    if (signal?.aborted) throw signal.reason;

    let result: ExtractedContent;
    if (!page) result = { text: fallback, status: 'partial' };
    else if (page.paywalled) result = { text: fallback, status: 'paywalled' };
    else if (page.text.length >= this.minChars) return { text: page.text, status: 'full' };
    else {
      const longer = page.text.length > fallback.length ? page.text : fallback;
      result = { text: longer, status: 'partial' };
    }

    if (!result.text) throw apiError('NO_CONTENT', 'No usable article content could be extracted.');
    return result;
  }

  /** Throws on any fetch failure or non-2xx status other than the paywall ones. */
  private async readPage(url: string, signal?: AbortSignal) {
    const { status, html } = await this.fetchHtml(url, { signal });
    if (status === 401 || status === 402 || status === 403) return { paywalled: true, text: '' };
    if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);

    const { document } = new JSDOM(html, { url }).window;
    if (hasPaywallMarkup(document)) return { paywalled: true, text: '' };
    const article = new Readability(document).parse();
    return { paywalled: false, text: article?.content ? toPlainText(article.content) : '' };
  }
}

/** True when any JSON-LD block (including `@graph` entries) says `isAccessibleForFree: false`. */
function hasPaywallMarkup(document: Document): boolean {
  const marksPaywall = (node: unknown): boolean => {
    if (Array.isArray(node)) return node.some(marksPaywall);
    if (!node || typeof node !== 'object') return false;
    const free = (node as Record<string, unknown>).isAccessibleForFree;
    if (free === false || String(free).toLowerCase() === 'false') return true;
    return Object.values(node).some(marksPaywall);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      if (marksPaywall(JSON.parse(script.textContent ?? ''))) return true;
    } catch {
      // Broken JSON-LD is common; ignore that block.
    }
  }
  return false;
}

/** Readability's cleaned HTML as plain text: collapsed whitespace, blank lines between paragraphs. */
function toPlainText(contentHtml: string): string {
  const { document } = new JSDOM(contentHtml).window;
  for (const el of document.querySelectorAll(BLOCKS)) {
    el.before(PARAGRAPH);
    el.after(PARAGRAPH);
  }
  return (document.body.textContent ?? '')
    .split(PARAGRAPH)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}
