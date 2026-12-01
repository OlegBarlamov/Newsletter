import { promises as dns } from 'node:dns';
import { BlockList, isIP } from 'node:net';

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const HTML_TYPES = ['text/html', 'application/xhtml+xml'];
// Browser-style but honest. Some sites (Wikipedia) answer 429 to a spoofed Chrome UA from Node.
const USER_AGENT = 'Mozilla/5.0 (compatible; NewsInsight/1.0; article summarizer)';

/** Addresses we never connect to. `BlockList` also matches IPv4-mapped IPv6 (`::ffff:127.0.0.1`). */
const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // unspecified / "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (includes cloud metadata 169.254.169.254)
  ['172.16.0.0', 12], // private
  ['192.168.0.0', 16], // private
  ['224.0.0.0', 3], // multicast and reserved
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
blocked.addAddress('::', 'ipv6'); // unspecified
blocked.addAddress('::1', 'ipv6'); // loopback
blocked.addSubnet('fc00::', 7, 'ipv6'); // unique-local
blocked.addSubnet('fe80::', 10, 'ipv6'); // link-local

type Lookup = (hostname: string, options: { all: true }) => Promise<{ address: string }[]>;

export interface SafeFetchOptions {
  signal?: AbortSignal;
  fetch?: typeof globalThis.fetch;
  lookup?: Lookup;
}

/** Throw unless `url` is http(s) and its host resolves only to public addresses. */
async function checkUrl(url: URL, lookup: Lookup) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Unsupported URL scheme ${url.protocol}`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, ''); // IPv6 literals come in brackets
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (addresses.length === 0) throw new Error('Host did not resolve');
  for (const address of addresses) {
    if (blocked.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')) {
      throw new Error('URL points to a private or reserved address');
    }
  }
}

/** Read the body as text, giving up once it passes `MAX_BYTES`. */
async function readCapped(res: Response): Promise<string> {
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('Page is too large');
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) {
        await res.body.cancel().catch(() => {});
        throw new Error('Page is too large');
      }
      chunks.push(chunk);
    }
  }
  const charset = /charset="?([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset ?? 'utf-8');
  } catch {
    decoder = new TextDecoder('utf-8'); // unknown charset label
  }
  return decoder.decode(Buffer.concat(chunks));
}

/**
 * Download an HTML page without letting the URL reach internal services (SSRF): http(s) only,
 * public addresses only (re-checked on every redirect), 10 s total, 5 MB cap.
 * `html` is only read for 2xx responses; for other statuses it is empty.
 *
 * Known limitation: the address check and fetch's own connection resolve DNS separately, so a
 * host that changes its answer in between (DNS rebinding) could still slip through.
 */
export async function safeFetchHtml(
  url: string,
  { signal, fetch = globalThis.fetch, lookup = dns.lookup }: SafeFetchOptions = {},
): Promise<{ status: number; html: string }> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let current = new URL(url);

  for (let hop = 0; ; hop++) {
    await checkUrl(current, lookup);
    const res = await fetch(current, {
      redirect: 'manual',
      signal: combined,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    });

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel().catch(() => {});
      if (hop >= MAX_REDIRECTS) throw new Error('Too many redirects');
      current = new URL(location, current);
      continue;
    }

    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      return { status: res.status, html: '' };
    }
    const type = (res.headers.get('content-type') ?? '').replace(/;.*/, '').trim().toLowerCase();
    if (!HTML_TYPES.includes(type)) {
      await res.body?.cancel().catch(() => {});
      throw new Error('Response is not HTML');
    }
    return { status: res.status, html: await readCapped(res) };
  }
}
