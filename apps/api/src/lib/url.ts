const TRACKING_PARAMS = new Set(['fbclid', 'gclid']);

/**
 * Canonical form of an article URL, used as the identity key for dedupe and caching:
 * lowercase host, no fragment, no `utm_*` / click-id params, sorted query, no trailing slash.
 */
export function normalizeUrl(raw: string): string {
  const url = new URL(raw);
  url.hostname = url.hostname.toLowerCase();
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  const result = url.toString();
  // Root path: "https://a.com/" -> "https://a.com", "https://a.com/?x=1" -> "https://a.com?x=1"
  return url.pathname === '/' ? result.replace(/\/(?=\?|$)/, '') : result;
}
