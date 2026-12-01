import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ArticleRef } from '@news-insight/shared';

/**
 * HMAC-SHA256 of the fields, in a fixed order, as base64url. Search results carry it, so
 * `POST /api/analyses` can accept only articles this server returned, unchanged.
 */
export function signArticle(secret: string, article: ArticleRef) {
  const { url, title, sourceId, outlet, publishedAt, snippet } = article;
  const payload = JSON.stringify([url, title, sourceId, outlet, publishedAt, snippet]);
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** True when `signature` matches the article fields (compared in constant time). */
export function isValidSignature(secret: string, article: ArticleRef, signature: string) {
  const expected = Buffer.from(signArticle(secret, article));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
