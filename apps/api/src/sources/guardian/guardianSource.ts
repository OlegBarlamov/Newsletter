import type { ArticleRef } from '@news-insight/shared';
import { z } from 'zod';
import type { GuardianSourceConfig } from '../config';
import { fetchJson, HttpError, type FetchFn } from '../http';
import { clip, htmlToText, isHttpUrl, toIsoDate } from '../text';
import { type NewsSource, type SourceContext, type SourceQuery, SourceError } from '../types';

export const GUARDIAN_SEARCH_URL = 'https://content.guardianapis.com/search';

export interface GuardianSourceDeps {
  fetch?: FetchFn;
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
}

const GuardianResponseSchema = z.object({
  response: z.object({
    pages: z.number().optional(),
    results: z.array(
      z.object({
        webUrl: z.string(),
        webTitle: z.string(),
        webPublicationDate: z.string().optional(),
        fields: z
          .object({ trailText: z.string().optional(), bodyText: z.string().optional() })
          .optional(),
      }),
    ),
  }),
});
type GuardianResult = z.infer<typeof GuardianResponseSchema>['response']['results'][number];

function toArticle(result: GuardianResult, sourceId: string): ArticleRef | null {
  const title = clip(htmlToText(result.webTitle), 1000);
  if (!title || !isHttpUrl(result.webUrl)) return null;
  const snippet = clip(htmlToText(result.fields?.trailText ?? ''), 10_000);
  const body = result.fields?.bodyText?.trim();
  return {
    url: result.webUrl,
    title,
    sourceId,
    outlet: 'The Guardian',
    publishedAt: toIsoDate(result.webPublicationDate),
    snippet: snippet || null,
    fullText: body ? clip(body, 500_000) : null,
  };
}

function toSourceError(err: unknown): unknown {
  if (err instanceof HttpError) {
    if (err.status === 401 || err.status === 403)
      return new SourceError('Guardian API key invalid');
    if (err.status === 429) return new SourceError('Guardian API rate limit reached');
  }
  return err;
}

/** The Guardian Content API: keyword search and the newest articles, with full body text. */
export function createGuardianSource(
  config: GuardianSourceConfig,
  deps: GuardianSourceDeps = {},
): NewsSource {
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => new Date());

  function pageUrl(query: string, fromDate: string, pageSize: number, page: number): string {
    const apiKey = env[config.apiKeyEnv]?.trim();
    if (!apiKey) throw new SourceError(`Guardian API key missing (set ${config.apiKeyEnv})`);
    const params = new URLSearchParams({
      'order-by': 'newest',
      'from-date': fromDate,
      'show-fields': 'bodyText,trailText',
      'page-size': String(pageSize),
      page: String(page),
      'api-key': apiKey,
    });
    if (query) params.set('q', query);
    return `${GUARDIAN_SEARCH_URL}?${params}`;
  }

  return {
    id: config.id,
    name: config.name,
    type: config.type,
    capabilities: { search: true, latest: true },
    async fetch({ text, maxAgeDays, limit }: SourceQuery, ctx: SourceContext) {
      const fromDate = new Date(now().getTime() - maxAgeDays * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const pageSize = Math.min(config.pageSize, limit);
      const articles: ArticleRef[] = [];
      try {
        for (let page = 1; page <= config.maxPages && articles.length < limit; page++) {
          const raw = await fetchJson(pageUrl(text.trim(), fromDate, pageSize, page), {
            fetch: deps.fetch,
            signal: ctx.signal,
          });
          const parsed = GuardianResponseSchema.safeParse(raw);
          if (!parsed.success) throw new SourceError('Unexpected response from the Guardian API');
          const { results, pages = 1 } = parsed.data.response;
          for (const result of results) {
            const article = toArticle(result, config.id);
            if (article) articles.push(article);
          }
          if (page >= pages || results.length === 0) break;
        }
      } catch (err) {
        throw toSourceError(err);
      }
      return articles.slice(0, limit);
    },
  };
}
