import { SourceError } from './types';

export type FetchFn = typeof fetch;

/** Some publishers (and Bing) serve reduced or blocked responses to non-browser agents. */
export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export const DEFAULT_TIMEOUT_MS = 8_000;
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

export interface HttpOptions {
  fetch?: FetchFn;
  /** Caller's signal (e.g. the aggregator's per-source timeout); combined with `timeoutMs`. */
  signal?: AbortSignal;
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
}

/** Non-2xx response. The message names the host only, so URLs carrying API keys never leak. */
export class HttpError extends SourceError {
  constructor(
    readonly status: number,
    host: string,
  ) {
    super(`HTTP ${status} from ${host}`);
    this.name = 'HttpError';
  }
}

/** GET a URL as text, with a timeout, a browser-like User-Agent and a response size cap. */
export async function fetchText(url: string, options: HttpOptions = {}): Promise<string> {
  const {
    fetch: fetchFn = fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
  } = options;
  const host = new URL(url).host;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetchFn(url, {
      signal,
      redirect: 'follow',
      headers: { 'User-Agent': BROWSER_USER_AGENT, ...options.headers },
    });
  } catch (err) {
    if (timeout.aborted) throw new SourceError(`${host} timed out after ${timeoutMs / 1000}s`);
    if (signal.aborted) throw err; // caller aborted: let them decide how to report it
    throw new SourceError(`Could not reach ${host}`, { cause: err });
  }

  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new HttpError(res.status, host);
  }

  const declared = Number(res.headers.get('content-length'));
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new SourceError(`Response from ${host} is too large`);
  }
  return readCapped(res, maxBytes, host);
}

/** GET a URL and parse it as JSON. */
export async function fetchJson(url: string, options: HttpOptions = {}): Promise<unknown> {
  const text = await fetchText(url, {
    ...options,
    headers: { Accept: 'application/json', ...options.headers },
  });
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new SourceError(`Invalid JSON from ${new URL(url).host}`, { cause: err });
  }
}

async function readCapped(res: Response, maxBytes: number, host: string): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new SourceError(`Response from ${host} is too large`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
