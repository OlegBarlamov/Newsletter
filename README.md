# News Insight

Search recent news, pick an article, get an AI summary and sentiment, and browse every stored analysis. Design: [SPEC.md](./SPEC.md) · Work plan: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

> **Status:** the full UX runs in mock mode. Postgres, GNews, OpenAI and the Vercel deploy are in progress (see IMPLEMENTATION_PLAN.md); Readability extraction is done.

## Quick start

Requires Node 22.9+, npm 10+ and Docker (for the local Postgres).

```bash
npm install
npm run db:up               # Postgres in Docker on localhost:5433
npm run dev                 # API :3001, web http://localhost:5180
```

`cp .env.example .env` is optional: the defaults run with no keys.

Database commands:

- `npm run db:up`: start the Postgres container and wait until it is ready.
- `npm run db:down`: stop it; the data is kept.
- `npm run db:reset`: stop it and delete the data.
- `npm run db:psql`: open `psql` in the database.

By default everything is mocked, so no keys are needed:

- `NEWS_SOURCE=mock`: fixture articles.
- `EXTRACTOR=mock`: content status comes from the URL.
- `LLM_PROVIDER=mock`: a deterministic fake analysis.
- `DATABASE_URL` unset: the Docker Postgres from `npm run db:up`.

## Mock scenarios

| Trigger                        | Result                                               |
| ------------------------------ | ---------------------------------------------------- |
| search query containing `fail` | source error (503)                                   |
| URL path `/paywall/`           | Paywalled badge, no summary (the LLM is not called)  |
| an article with no snippet     | Unreadable badge, no summary (the LLM is not called) |
| URL path `/llm-error/`         | 503 LLM unavailable                                  |

Analyzing the same URL again returns the stored result (`cached: true`); failed analyses store nothing.

## Features

- **Top stories**: the source's latest headlines.
- **Search**: live from the news source, up to 10 results.
- **Analyze**: TL;DR, key points and sentiment: how good or bad the news is, not the writing style (label, score from -1 to 1, rationale). Always in English. Stored by URL, so an article is analyzed once.
- **History**: every analysis, filterable by text and sentiment, with "Load more" and a detail page.

## API

| Method | Path                                         | Notes                                                                                                     |
| ------ | -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                                | LLM provider and source                                                                                   |
| GET    | `/api/search?q=&before=`                     | `{ results, nextBefore }`; empty `q` = Top stories; pass `nextBefore` back as `before` for older articles |
| POST   | `/api/analyses`                              | body `ArticleRef` → `{ analysis, cached }`                                                                |
| GET    | `/api/analyses?q=&sentiment=&offset=&limit=` | `{ items, nextOffset }`                                                                                   |
| GET    | `/api/analyses/:id`                          | detail                                                                                                    |

Errors share one shape: `{ error: { code, message } }`.

## Environment

`.env.example` lists the names; keys live only in server env (`.env` locally, Vercel project settings in production) and never reach git or the browser.

| Variable                  | Default   | Meaning                                                        |
| ------------------------- | --------- | -------------------------------------------------------------- |
| `DATABASE_URL`            | Docker DB | Postgres URL (Neon); `memory://` = in-memory PGlite            |
| `LLM_PROVIDER`            | `mock`    | `mock` or `openai`                                             |
| `OPENAI_API_KEY`          |           | required when `LLM_PROVIDER=openai`                            |
| `OPENAI_MODEL`            |           | required when `LLM_PROVIDER=openai`                            |
| `OPENAI_TEMPERATURE`      |           | 0–2, e.g. `0.2`; unset = not sent (reasoning models reject it) |
| `EXTRACTOR`               | `mock`    | `mock` or `readability`                                        |
| `NEWS_SOURCE`             | `mock`    | `mock` or `gnews`                                              |
| `GNEWS_API_KEY`           |           | required when `NEWS_SOURCE=gnews`                              |
| `HEADLINES_CACHE_TTL_MIN` | `180`     | minutes Top stories pages are cached; 0 = off                  |
| `LLM_MAX_INPUT_CHARS`     | `24000`   | article text sent to the LLM is capped here                    |
| `MIN_FULLTEXT_CHARS`      | `1200`    | shorter extracted text counts as partial (not summarized)      |
| `MOCK_LATENCY_MS`         | `500`     | simulated delay in mock mode                                   |
| `PORT`                    | `3001`    | API port                                                       |

## Deploy (Vercel)

1. Import the repo into Vercel. The web app is static; the API runs as one Vercel Function (`vercel.json` holds the rewrites).
2. Add Neon Postgres through the Vercel integration; it sets `DATABASE_URL`. Migrations run in the build.
3. Set `LLM_PROVIDER=openai`, `EXTRACTOR=readability`, `NEWS_SOURCE=gnews`, `OPENAI_API_KEY`, `OPENAI_MODEL` and `GNEWS_API_KEY`.

## Scripts

`npm run dev` · `npm run build` · `npm run typecheck` · `npm test` · `npm run lint` · `npm run format` · `npm run db:migrate` · `npm run db:up` / `db:down` / `db:reset` / `db:psql`

## Adding a news source

Write an adapter in `apps/api/src/sources/` that implements `NewsSource` (`latest` and `search`), then add its value to the `NEWS_SOURCE` options in `loadConfig` (`apps/api/src/config.ts`) and one `case` in `createNewsSource` (`apps/api/src/sources/index.ts`).

## Layout

```
packages/shared   TypeScript types shared by both apps (the API contract)
apps/api          Fastify: routes/, services/, sources/, extraction/, llm/, repositories/
apps/web          Vite + React + TanStack Query + Tailwind
```
