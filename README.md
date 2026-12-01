# News Insight

Search recent news, pick an article, get an AI summary and sentiment, and browse every stored analysis. Design: [SPEC.md](./SPEC.md) · Work plan: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

> **Status:** search uses real sources (Bing News RSS, BBC and NPR feeds). Analysis and storage are still **mock / in-memory**. In progress (see IMPLEMENTATION_PLAN.md): Postgres, ingestion with database-first search, GNews, OpenAI, full-text extraction, and deployment to Vercel.

## Quick start

Requires Node 22.9+ and npm 10+. Docker is not needed.

```bash
npm install
cp .env.example .env        # optional: defaults run with no keys
npm run dev                 # API :3001, web http://localhost:5180
```

By default the app runs in **mock mode**, so the full UX works with no keys:

- `MOCK_SOURCES=true`: fixture news sources.
- `EXTRACTOR=mock`: content status is taken from the URL.
- `LLM_PROVIDER=mock`: a deterministic fake analysis.
- If `DATABASE_URL` is unset, the app uses an embedded Postgres (PGlite) at `./data/pglite`.

To try every state, see [Mock scenarios](#mock-scenarios).

To use a real Postgres instead: `docker compose up -d db` and set `DATABASE_URL=postgres://news:news@localhost:5432/news`.

## Mock scenarios

In mock mode (the default) every state can be reproduced deterministically. The fixtures are about 40 articles from 3 outlets on `example.com`, with timestamps relative to when the API started. Every URL scenario is on the first page of Top stories.

Sources: `mock-wire`, `mock-fulltext` (sends the full text), `mock-feed` and `mock-gnews`.

| Trigger                                                              | Result                                                                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Refresh** (`POST /api/feed/refresh`)                               | `mock-wire`, `mock-fulltext` and `mock-gnews` are `ok` and add 3 new "breaking" stories; `mock-feed` always fails (`error`) |
| Refresh again within `REFRESH_COOLDOWN_MIN` (15)                     | every source is `skipped`                                                                                                   |
| `GET /api/cron/refresh` without `Authorization: Bearer $CRON_SECRET` | 401 (always 401 when `CRON_SECRET` is unset)                                                                                |
| search `ai`                                                          | more than one page ("Load more")                                                                                            |
| query contains `fail`                                                | warning: "Mock RSS Feed timed out after 8s (simulated failure)"; the other sources still return results                     |
| query contains `quota`                                               | warning: "GNews daily limit reached"                                                                                        |
| query contains `rare`                                                | 3 stored matches, so a simulated live fetch adds 4 more (they stay stored and also show in Top stories)                     |

On page 1 of a keyword search with fewer than `SEARCH_MIN_RESULTS` (10) stored matches, the search simulates a live fetch; that fetch is what produces the `fail` and `quota` warnings.

| Article (click **Analyze**)                           | URL                                                               | Result                        |
| ----------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------- |
| Contoso posts record AI chip revenue…                 | `https://example.com/ledger/contoso-ai-chip-results`              | Full text                     |
| Riverton opens its first solar-powered public library | `https://example.com/northwind-herald/city-opens-solar-library`   | Partial (snippet only)        |
| Central bank holds interest rates steady…             | `https://example.com/paywall/northwind-herald/central-bank-rates` | Paywalled badge               |
| Long read: how drought is reshaping farming…          | `https://example.com/longread/northwind-herald/drought-farming`   | Full, input truncated         |
| Underdogs win the regional football final…            | `https://example.com/northwind-herald/underdogs-win-final`        | 422 `NO_CONTENT` (no snippet) |
| Council agrees budget with extra money for parks      | `https://example.com/llm-quota/northwind-herald/council-budget`   | 503 `LLM_UNAVAILABLE`         |
| Startup launches an AI assistant for small shops      | `https://example.com/llm-timeout/tech-review/ai-assistant-launch` | 504 `LLM_TIMEOUT`             |
| Holiday retail sales beat forecasts…                  | `https://example.com/llm-invalid/ledger/retail-sales-holiday`     | 502 `LLM_INVALID_OUTPUT`      |

Any other article from `mock-fulltext` is Full and the rest are Partial. Analyzing the same URL again returns the stored result (`cached: true`); failed analyses store nothing. The mock analysis is deterministic: sentiment comes from cue words, and the TL;DR and key points from the first sentences.

## Features

- **Top stories**: the latest stored articles. They refresh daily, or on demand with the **Refresh** button.
- **Search**: searches the stored articles first. If there are too few matches, it fetches live from GNews and Bing and stores the results. Results are newest first, with "Load more".
- **Analyze**: summary (TL;DR and key points) plus sentiment (label, score from -1 to 1, rationale). Results are stored by URL, so the same article is never analyzed twice.
- **History**: every analysis, filterable by text, sentiment and source, plus a detail page.

## How it works

- **Sources** (`config/sources.json`, validated at startup):
  - GNews (`GNEWS_API_KEY`): search and top headlines.
  - Bing News RSS: keyword search, no key needed.
  - BBC and NPR RSS feeds.
  - A failing source, or one whose quota is used up, shows up as a warning; the others still answer.
- **Ingestion**: Vercel Cron calls `/api/cron/refresh` once a day, and the Refresh button calls `/api/feed/refresh`. Each source has a cooldown, so repeated clicks are harmless.
- **Analysis**: fetch the page and extract text with Readability; fall back to the snippet and mark the result Partial or Paywalled. Then OpenAI structured output, zod validation, and save to Postgres.
- **Pagination**: stateless keyset cursors on every list.

## API

| Method | Path                                                   | Notes                                      |
| ------ | ------------------------------------------------------ | ------------------------------------------ |
| GET    | `/api/health`                                          | LLM provider, source status                |
| GET    | `/api/sources`                                         | for UI filters and "updated X ago"         |
| GET    | `/api/search?q=&cursor=&limit=`                        | `{ results, warnings, nextCursor }`        |
| POST   | `/api/feed/refresh`                                    | manual ingestion (cooldown per source)     |
| GET    | `/api/cron/refresh`                                    | Vercel Cron; `Bearer $CRON_SECRET`         |
| POST   | `/api/analyses`                                        | body `ArticleRef` → `{ analysis, cached }` |
| GET    | `/api/analyses?q=&sentiment=&sourceId=&cursor=&limit=` | history                                    |
| GET    | `/api/analyses/:id`                                    | detail                                     |

Errors share one shape: `{ error: { code, message } }`.

## Environment

See `.env.example` (names only) and SPEC §6. Keys live only in server env (`.env` locally, Vercel project settings in production). They are never committed or sent to the browser.

## Deploy (Vercel)

1. Import the repo into Vercel. The web app is static and the API runs as one Vercel Function. `vercel.json` defines the rewrites and the daily cron.
2. Add Neon Postgres through the Vercel integration; it sets `DATABASE_URL`. Migrations run in the build.
3. Set `LLM_PROVIDER=openai`, `EXTRACTOR=readability`, `MOCK_SOURCES=false`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GNEWS_API_KEY` and `CRON_SECRET`.

## Scripts

`npm run dev` · `npm run build` · `npm run typecheck` · `npm test` · `npm run lint` · `npm run format` · `npm run db:migrate`

## Adding a news source

- **A plain RSS or Atom feed** needs no code: add an `rss` entry to `config/sources.json`.
- **An API source** takes three steps:
  1. Write an adapter in `apps/api/src/sources/<name>/` that returns a `NewsSource`.
  2. Add its zod schema to `sources/config.ts`.
  3. Register it in `sources/registry.ts`, and add a fixture test.

## Layout

```
packages/shared   zod schemas + types shared by both apps
apps/api          Fastify: routes/, services/, sources/, ingest/, db/, repositories/
apps/web          Vite + React + TanStack Query + Tailwind
config/           sources.json
```
