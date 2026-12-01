# News Insight

Search recent news, generate an AI summary and sentiment analysis for an article, and browse the stored results. See [SPEC.md](./SPEC.md) for the full design.

> **Status:** search uses **real news sources** (Bing News RSS, BBC/NPR feeds, optional Guardian API; see [News sources](#news-sources)). Extraction and the LLM are still **mock** services with in-memory stores (analyses, To Read list, search snapshots). Real extraction, LLM providers and SQLite come next.

## Requirements

- Node.js 22.9+ (developed on Node 24), npm 10+. No other global tools.

## Getting started

```bash
npm install
cp .env.example .env   # optional; defaults work without it
npm run dev            # API on http://localhost:3001, web on http://localhost:5180
```

Open http://localhost:5180. With no query the search page shows **Top stories** (the latest feed); search for e.g. `AI` or `storm`. No API keys are needed. For offline work set `MOCK_SOURCES=true`: search then uses fixtures, and a query containing `fail` simulates a failing source so you can see the warnings banner. Bookmark articles to add them to **To Read**.

The web dev server uses port **5180** with `strictPort`, so it fails loudly instead of silently picking another port if 5180 is taken.

## Features

- **Search / Top stories** — an empty query shows the latest feed; results are merged, deduped and newest first. There is no date picker: a fixed server-side recency window (`SEARCH_MAX_AGE_DAYS`, default 30) drops older articles from every source. "Load more" pages through a server-side snapshot of the merged list (see below).
- **Analyze** an article inline (summary, key points, sentiment), or open its detail page.
- **To Read** — bookmark any article (optimistic, rolled back if the request fails); list, analyze or remove saved articles at `/to-read`.
- **History** — every analysis, filterable by text, sentiment and source, with "Load more".

## Pagination

All list endpoints take `cursor` and `limit` (default 10, max 50) and return `nextCursor` (`null` on the last page). Cursors are opaque base64url strings.

- **Search** (`GET /api/search`) — the first page runs the search and stores the merged list in an in-memory `SearchSnapshotCache` (TTL 5 min, max 50 snapshots) under a `searchId`; the cursor holds `{ searchId, offset }`. Later pages read the snapshot, so the order is stable and nothing repeats. An expired or unknown cursor returns **410 `CURSOR_EXPIRED`** and the UI restarts the search from page 1. Warnings come with the first page only. `analysisId` / `readingListId` are looked up per page.
- **History** (`GET /api/analyses`) and **To Read** (`GET /api/reading-list`) — keyset cursors on (`createdAt`, `id`) and (`addedAt`, `id`), implemented by the repositories.

## API

| Method | Path                                                   | Notes                                                            |
| ------ | ------------------------------------------------------ | ---------------------------------------------------------------- |
| GET    | `/api/health`                                          | LLM provider and enabled sources                                 |
| GET    | `/api/sources`                                         | for UI filters                                                   |
| GET    | `/api/search?q=&cursor=&limit=`                        | `{ results, warnings, nextCursor }`                              |
| POST   | `/api/analyses`                                        | body `ArticleRef` → `{ analysis, cached }`                       |
| GET    | `/api/analyses?q=&sentiment=&sourceId=&cursor=&limit=` | `{ items, nextCursor }`                                          |
| GET    | `/api/analyses/:id`                                    | analysis + `readingListId?`                                      |
| GET    | `/api/reading-list?cursor=&limit=`                     | `{ items, nextCursor, total }`                                   |
| PUT    | `/api/reading-list`                                    | body `ArticleRef` → `{ item, created }` (201 new / 200 existing) |
| DELETE | `/api/reading-list/:id`                                | 204, or 404                                                      |

Errors share one shape: `{ error: { code, message } }`.

## Scripts (run from the repo root)

| Command             | What it does                                         |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | API (`tsx watch`) and web (Vite) via `concurrently`  |
| `npm run build`     | Typecheck all workspaces, then build the web app     |
| `npm run typecheck` | `tsc` in every workspace                             |
| `npm test`          | Vitest in every workspace                            |
| `npm run lint`      | ESLint (flat config, typescript-eslint, React hooks) |
| `npm run format`    | Prettier                                             |

## News sources

The search core (`apps/api/src/sources/aggregator.ts`) only knows the `NewsSource` interface (`sources/types.ts`): an id, a name, capabilities `{ search, latest }` and `fetch({ text, maxAgeDays, limit }, { signal })`. An empty `text` means "latest feed". Sources are configured in [`config/sources.json`](./config/sources.json), validated with zod at startup (an invalid file stops the server with a readable error).

| Provider         | Type       | Search               | Latest feed | Notes                                                          |
| ---------------- | ---------- | -------------------- | ----------- | -------------------------------------------------------------- |
| Bing News        | `rss`      | yes (search feed)    | no          | no key; publisher URL unwrapped from the `url` param; 3 pages  |
| BBC World / Tech | `rss`      | local keyword filter | yes         | static feeds                                                   |
| NPR News         | `rss`      | local keyword filter | yes         | static feed                                                    |
| The Guardian     | `guardian` | yes                  | yes         | needs `GUARDIAN_API_KEY` (free); returns the full article body |

How a search runs: an empty query goes to the latest-capable sources, a keyword query to the search-capable ones. They run in parallel with a per-source timeout (`perSourceTimeoutMs`, 8 s); a failing or slow source becomes a **warning** and the others still return. Results are deduped by normalized URL (preferring the copy with full text, then the longer snippet), items older than `SEARCH_MAX_AGE_DAYS` are dropped (undated items are kept, sorted last), the list is sorted newest first and capped at `maxMergedResults`.

Config format:

```jsonc
{
  "search": { "perSourceTimeoutMs": 8000, "maxResultsPerSource": 50, "maxMergedResults": 150 }, // all optional
  "sources": [
    // RSS search feed: {query} is URL-encoded; pageParam gets 1-based offsets (first=1, 11, 21)
    {
      "id": "bing",
      "type": "rss",
      "name": "Bing News",
      "enabled": true,
      "urlTemplate": "https://www.bing.com/news/search?q={query}&format=rss&mkt=en-US",
      "linkParam": "url",
      "pageParam": "first",
      "maxPages": 3,
    },
    // RSS static feeds (RSS 2.0 or Atom): latest feed; search filters locally (all terms, title + snippet)
    {
      "id": "npr",
      "type": "rss",
      "name": "NPR News",
      "enabled": true,
      "feeds": ["https://feeds.npr.org/1001/rss.xml"],
    },
    // Guardian Content API: the key is read from the named env var, never stored in this file
    {
      "id": "guardian",
      "type": "guardian",
      "name": "The Guardian",
      "enabled": true,
      "apiKeyEnv": "GUARDIAN_API_KEY",
      "pageSize": 50,
      "maxPages": 1,
    },
  ],
}
```

An `rss` source needs exactly one of `feeds` or `urlTemplate`. A source whose `apiKeyEnv` is unset is disabled with a startup warning (the key value is never logged) and shows `enabled: false` in `GET /api/sources`.

Environment variables:

- `GUARDIAN_API_KEY` — optional; get a free developer key at https://open-platform.theguardian.com/access/.
- `MOCK_SOURCES` — `true` uses offline fixtures instead of the real sources (default `false`).
- `SOURCES_CONFIG` — path to the sources config, absolute or relative to the repo root (default `config/sources.json`).

Caveats:

- **Plain RSS has no search.** Static feeds are filtered locally, so they only find what is in the current feed (a few dozen items). That is why a real search feed (Bing) is the default for keyword queries.
- **Bing News RSS is unofficial** and undocumented: it returns about 10 items per page, ranks by relevance (we request date sorting, and the recency window drops older items), and could change or rate-limit at any time. It sits behind the `NewsSource` interface, so it can be replaced.
- The Guardian free tier is rate-limited; a 401/403 shows the warning "Guardian API key invalid".

**Adding a provider:**

1. Write an adapter in `apps/api/src/sources/<provider>/` that returns a `NewsSource` (use `fetchText`/`fetchJson` from `sources/http.ts` for timeouts, size cap and errors; throw `SourceError` with a user-friendly message).
2. Add its zod schema to the discriminated union in `sources/config.ts`.
3. Register the factory in `SOURCE_FACTORIES` in `sources/registry.ts`, add an entry to `config/sources.json`, and add tests with a saved fixture under `apps/api/test/sources/`.

A new RSS/Atom feed needs no code: just add an `rss` entry to the config.

## Layout

```
packages/shared   zod schemas + inferred types (consumed as TS source by both apps)
apps/api          Fastify API; routes/, services/ (interfaces + mock/in-memory impls), sources/ (news adapters)
config            sources.json (news source config)
apps/web          Vite + React + TanStack Query + Tailwind; /api is proxied to :3001
```
