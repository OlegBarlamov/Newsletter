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

Mock scenarios for trying every state (search terms `fail`, `quota` and `rare`; paywall and LLM-error articles) are listed in IMPLEMENTATION_PLAN.md (wave 0b) and will move here.

To use a real Postgres instead: `docker compose up -d db` and set `DATABASE_URL=postgres://news:news@localhost:5432/news`.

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
