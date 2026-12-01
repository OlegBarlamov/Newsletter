import type { ArticleRef } from '@news-insight/shared';
import { XMLParser } from 'fast-xml-parser';
import { SourceError } from '../types';
import { clip, htmlToText, isHttpUrl, toIsoDate } from '../text';

export interface ParseFeedOptions {
  sourceId: string;
  /** Outlet used when an item has no `<source>` element (usually the feed or source name). */
  fallbackOutlet: string;
  /** Unwrap redirect links: take the real URL from this query param (Bing: `url`). */
  linkParam?: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true, // <News:Source>, <dc:date>, <atom:link> → Source, date, link
  parseTagValue: false, // keep every value a string
  trimValues: true,
  isArray: (name) => ['item', 'entry', 'link'].includes(name),
});

type XmlNode = Record<string, unknown>;

/** Text content of a node that may be a string, `{ '#text': ... }`, or an array of either. */
function text(node: unknown): string {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return text(node[0]);
  if (typeof node === 'object') return text((node as XmlNode)['#text']);
  return '';
}

/** First child whose (namespace-stripped) name matches case-insensitively, e.g. `source`/`Source`. */
function child(node: XmlNode, name: string): unknown {
  const key = Object.keys(node).find((k) => k.toLowerCase() === name);
  return key === undefined ? undefined : node[key];
}

function unwrapLink(link: string, linkParam?: string): string {
  if (!linkParam || !isHttpUrl(link)) return link;
  const inner = new URL(link).searchParams.get(linkParam);
  return inner && isHttpUrl(inner) ? inner : link;
}

/** Atom `<link>`s: prefer rel="alternate" (or no rel), fall back to the first href. */
function atomLink(links: unknown): string {
  const list = (Array.isArray(links) ? links : [links]).filter(
    (l): l is XmlNode => typeof l === 'object' && l !== null,
  );
  const alternate = list.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate') ?? list[0];
  return typeof alternate?.['@_href'] === 'string' ? alternate['@_href'] : '';
}

function toArticle(
  fields: { title: string; link: string; summary: string; date: string; outlet: string },
  options: ParseFeedOptions,
): ArticleRef | null {
  const url = unwrapLink(fields.link.trim(), options.linkParam);
  const title = clip(htmlToText(fields.title), 1000);
  if (!title || !isHttpUrl(url)) return null;
  const snippet = clip(htmlToText(fields.summary), 10_000);
  return {
    url,
    title,
    sourceId: options.sourceId,
    outlet: clip(htmlToText(fields.outlet) || options.fallbackOutlet, 200),
    publishedAt: toIsoDate(fields.date),
    snippet: snippet || null,
  };
}

/** Parse an RSS 2.0 or Atom document into articles; items without a title or http(s) link are skipped. */
export function parseFeed(xml: string, options: ParseFeedOptions): ArticleRef[] {
  let doc: XmlNode;
  try {
    doc = parser.parse(xml) as XmlNode;
  } catch (err) {
    throw new SourceError('Feed is not valid XML', { cause: err });
  }

  const rss = (doc.rss as XmlNode | undefined)?.channel as XmlNode | undefined;
  if (rss) {
    const items = (rss.item as XmlNode[] | undefined) ?? [];
    return items
      .map((item) =>
        toArticle(
          {
            title: text(item.title),
            link: text(item.link),
            summary: text(item.description),
            date: text(item.pubDate) || text(item.date),
            outlet: text(child(item, 'source')),
          },
          options,
        ),
      )
      .filter((a): a is ArticleRef => a !== null);
  }

  const feed = doc.feed as XmlNode | undefined;
  if (feed) {
    const entries = (feed.entry as XmlNode[] | undefined) ?? [];
    return entries
      .map((entry) =>
        toArticle(
          {
            title: text(entry.title),
            link: atomLink(entry.link),
            summary: text(entry.summary) || text(entry.content),
            date: text(entry.published) || text(entry.updated),
            outlet: text((entry.source as XmlNode | undefined)?.title),
          },
          options,
        ),
      )
      .filter((a): a is ArticleRef => a !== null);
  }

  throw new SourceError('Response is not an RSS or Atom feed');
}
