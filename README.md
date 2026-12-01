# News Insight

Search recent news, pick an article, get an AI summary and sentiment, and browse every stored analysis. Design: [SPEC.md](./SPEC.md) · Work plan: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

> **Status:** the full UX runs in mock mode. Postgres, GNews, OpenAI and the Render deploy (`render.yaml`) are in progress (see IMPLEMENTATION_PLAN.md); Readability extraction is done.

## Quick start

Requires Node 22.9+ (22 or 24), npm 10+ and Docker (for the local Postgres).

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
| POST   | `/api/analyses`                              | body `AnalyzeRequest` (a search result + its `signature`) → `{ analysis, cached }`                        |
| GET    | `/api/analyses?q=&sentiment=&offset=&limit=` | `{ items, nextOffset }`                                                                                   |
| GET    | `/api/analyses/:id`                          | detail                                                                                                    |

Errors share one shape: `{ error: { code, message } }`.

## Environment

`.env.example` lists the names; keys live only in server env (`.env` locally, the Render dashboard in production) and never reach git or the browser.

| Variable                  | Default     | Meaning                                                         |
| ------------------------- | ----------- | --------------------------------------------------------------- |
| `DATABASE_URL`            | Docker DB   | Postgres URL; `memory://` = in-memory PGlite                    |
| `LLM_PROVIDER`            | `mock`      | `mock` or `openai`                                              |
| `OPENAI_API_KEY`          |             | required when `LLM_PROVIDER=openai`                             |
| `OPENAI_MODEL`            |             | required when `LLM_PROVIDER=openai`                             |
| `OPENAI_TEMPERATURE`      |             | 0–2, e.g. `0.2`; unset = not sent (reasoning models reject it)  |
| `EXTRACTOR`               | `mock`      | `mock` or `readability`                                         |
| `NEWS_SOURCE`             | `mock`      | `mock` or `gnews`                                               |
| `GNEWS_API_KEY`           |             | required when `NEWS_SOURCE=gnews`                               |
| `HEADLINES_CACHE_TTL_MIN` | `180`       | minutes Top stories pages are cached; 0 = off                   |
| `ARTICLE_SIGNING_SECRET`  | dev value   | signs search results; 32+ chars; required in production         |
| `LLM_MAX_INPUT_CHARS`     | `24000`     | article text sent to the LLM is capped here                     |
| `MIN_FULLTEXT_CHARS`      | `1200`      | shorter extracted text counts as partial (not summarized)       |
| `MOCK_LATENCY_MS`         | `500`       | simulated delay in mock mode                                    |
| `PORT`                    | `3001`      | API port (Render sets it)                                       |
| `HOST`                    | `localhost` | interface to listen on; `0.0.0.0` in production (`render.yaml`) |

## Deploy (Render)

Production is one free Render web service plus a free Render Postgres database, both described in [`render.yaml`](./render.yaml) (a Render Blueprint). The service runs the Fastify server, which also serves the built web app: one URL, no CORS. Build: `npm ci && npm run build`; start: `npm start`, which applies pending migrations and then listens.

### First time

1. Push the repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo and the branch (normally `main`). Render reads `render.yaml` and shows the database and the web service.
3. Enter `OPENAI_API_KEY`, `GNEWS_API_KEY` and `ARTICLE_SIGNING_SECRET` (generate it with `openssl rand -hex 32`) when asked. They are stored in Render only, never in the repo. A Blueprint created before `ARTICLE_SIGNING_SECRET` existed needs it added on the service's **Environment** page.
4. Wait for the first deploy to go live, open the service URL and check `<url>/api/health`.

Free tier limits:

- The service sleeps after 15 minutes without traffic; the next request waits about a minute while it wakes.
- The free database is deleted about 30 days after it was created (Render emails first and allows 14 more days to upgrade it). To start over with a new one, either delete the database in the dashboard and sync the Blueprint again (**Blueprints → the Blueprint → Manual Sync**), or create a new free database yourself and set the web service's `DATABASE_URL` to its **Internal Database URL**. Migrations create the tables on the next start. The old data is lost; a workspace can only have one free database at a time.

### Releasing a change

Every push to the Blueprint's branch (normally `main`) rebuilds and redeploys the one service. Server-only and client-only changes deploy the same way, because the server builds and serves the client.

Before pushing, run:

```bash
npm run typecheck && npm test && npm run lint && npx prettier --check . && npm run build
```

To try the production build locally: `npm run db:up`, then `npm run build && npm start`, and open http://localhost:3001.

- **Server change:** commit and push. Wait until the deploy is **Live** in the Render dashboard (the service's **Events**), then check `/api/health` and the **Logs**.
- **Client change:** the same push. After the deploy, reload the page: `index.html` is never cached, so the new client loads (there is no CDN to purge).
- **Database schema change:** edit `apps/api/src/db/schema.ts`, run `npm run db:generate`, run `npx prettier --write apps/api/drizzle`, and commit the new migration with the code. It is applied when the new version starts.
- **Env var change:** edit it in the service's **Environment** page; saving redeploys the service.
- **Manual redeploy** (a failed or skipped deploy): **Manual Deploy → Deploy latest commit**.
- **Rollback:** in the service's **Events**, pick an earlier successful deploy and click **Rollback**. A rollback does not undo database migrations, so keep schema changes backward compatible.

## Scripts

`npm run dev` · `npm run build` · `npm start` · `npm run typecheck` · `npm test` · `npm run lint` · `npm run format` · `npm run db:migrate` · `npm run db:up` / `db:down` / `db:reset` / `db:psql`

## Adding a news source

Write an adapter in `apps/api/src/sources/` that implements `NewsSource` (`latest` and `search`), then add its value to the `NEWS_SOURCE` options in `loadConfig` (`apps/api/src/config.ts`) and one `case` in `createNewsSource` (`apps/api/src/sources/index.ts`).

## Layout

```
packages/shared   TypeScript types shared by both apps (the API contract)
apps/api          Fastify: routes/, services/, sources/, extraction/, llm/, repositories/
apps/web          Vite + React + TanStack Query + Tailwind
```
