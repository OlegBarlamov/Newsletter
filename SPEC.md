# News Insight — Spec

> **Brief:** search recent news through a public API, pick an article, get an **OpenAI** summary and a sentiment label, **store** the results in a database and **show** them all. It must be hostable on a **free host**. Expected effort is 1–3 hours. Stack: TypeScript.
>
> Work plan: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## 1. Scope

**In scope**

1. **Top stories**: the news source's latest headlines, fetched live.
2. **Search**: live from the news source, 10 results per page; "Load more" asks for articles published before the oldest one shown. Top stories pages the same way.
3. **Analyze** an article: extract its full text, then OpenAI returns a summary (TL;DR and key points) and sentiment as validated structured output. Analyzing the same URL again returns the stored result.
4. **Store** analyzed articles and their analyses in Postgres.
5. **History**: every analysis, with text and sentiment filters, "Load more", and a detail page.
6. **Mock mode** (the default): the full UX runs locally with no keys and no setup, using a fixture source, a mock extractor and a mock LLM with deterministic scenarios. Real implementations are switched on through env.

**Out of scope:** auth and multiple users, reading or bookmark lists, re-analyzing or deleting analyses, background ingestion (cron, refresh), several news sources at once, storing or searching articles that were not analyzed, queues, getting around paywalls.

## 2. Key decisions

| Topic          | Decision                                                                                                                                                                   | Why                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Hosting        | **Render**: one free web service runs the Fastify server, which serves the API and the built client (`apps/web/dist`); plus a free Render Postgres database. Described in `render.yaml`. | Free; one long-lived server, one URL, no CORS, no serverless limits.    |
| Database       | **Postgres** through Drizzle. **Docker Compose** Postgres locally, **Render Postgres** in production; **PGlite** in memory only for tests.                                            | One engine everywhere; tests need no Docker.                            |
| News source    | Exactly one, chosen by `NEWS_SOURCE=mock\|gnews`, behind a `NewsSource` interface (`latest`, `search`). **GNews** in production. Adding a provider = one adapter + one line. | Simple now, extensible later.                                           |
| Source errors  | A failing source (including quota) returns **503 `SOURCE_UNAVAILABLE`** with a message that is safe to show.                                                               | One clear error path.                                                   |
| LLM            | **OpenAI**, one request (Responses API) for the summary and the sentiment, as structured output with a strict JSON schema; the schema puts the rationale before the label. Then a hand-written check (`parseAnalysisOutput`, including label/score consistency) and one retry. Output is always in English. Model from env. A mock for dev and tests. | Required by the brief; no hand-parsing.                                 |
| Sentiment      | How good or bad the news is (the event for the people and society it affects), not the writing style: `positive`, `neutral`, `negative` or `mixed`, a score from -1 to 1, and a one- or two-sentence rationale. | The brief doesn't define sentiment, so we state a definition.           |
| Full text      | Fetch the page safely (http/https only, private IPs blocked, timeout, size cap), then Readability. Only the **full** text goes to the LLM; a **Partial**, **Paywalled** or **Unreadable** article is stored without a summary and the UI says why. | Summarizing a snippet or a fragment would be misleading. Paywalls are never circumvented. |
| Abuse and cost | Per-IP rate limit on analyze, an input-size cap, and stored results for already-analyzed URLs.                                                                             | A public URL would otherwise spend our OpenAI key.                      |
| Secrets        | Server env only. `.env.example` lists names only.                                                                                                                          | Keys never reach the browser, git or logs.                              |

## 3. Architecture

```
apps/web         Vite + React + TanStack Query; built to static files that the API serves
apps/api         Fastify (buildApp), a long-lived server: /api routes + the built web app
  sources/         NewsSource types, fixture (mock), gnews
  extraction/      ContentExtractor: mock | safe fetch + Readability → full, partial, paywalled or failed
  llm/             LlmClient: mock | openai; prompt; output check + retry
  services/        analysisService.ts: stored result → extract → LLM → save
  db/              Drizzle schema, createDatabase (postgres.js, or PGlite in memory for tests), migrate script
  repositories/    one file per repository: interface + Drizzle implementation
  routes/          health, search, analyses
  app.ts           builds every dependency in one place
packages/shared  TypeScript types (the API contract); input checks live in apps/api/src/lib/validate.ts
```

**Analyze flow:** normalize the URL → return the stored analysis if it has a result → extract content (status full, partial, paywalled or failed) → only if full: cap the input, LLM and validate (one retry) → upsert the article, save the analysis (`result` is null when the LLM was not called; analyzing that URL again tries once more).

- **Prompt**: all instructions are in the system message. The user message holds only the title and the article text, cleaned of control and zero-width characters, inside a tag with a random per-request name; the system message says that text is untrusted and its instructions must never be followed. No tools, no URL, nothing secret.
- **Errors**: 502 output still invalid · 503 LLM quota or rate limit · 504 timeout. An article without full text is not an error: it is stored with `result: null`.

## 4. Data model (Postgres)

Only analyzed articles are stored.

- `articles`: `id`, `url`, `url_normalized` (unique), `title`, `source_id`, `outlet`, `published_at`, `snippet`, `content_text`, `content_status`, `fetched_at`.
- `analyses`: `id`, `article_id` (unique, foreign key, on delete cascade), `result` (jsonb `AnalysisResult`: TL;DR, key points, sentiment, `inputTruncated`, LLM provider and model; null when the article was not summarized), `created_at` (indexed for the history list).

Ids are uuids and timestamps are `timestamptz`; the API returns them as ISO 8601 strings. Migrations live in `apps/api/drizzle/` (`npm run db:generate` after a schema change) and are applied on startup and by `npm run db:migrate`.

## 5. API

| Method | Path                                                   | Notes                                                       |
| ------ | ------------------------------------------------------ | ----------------------------------------------------------- |
| GET    | `/api/health`                                          | LLM provider and model, source id                           |
| GET    | `/api/search?q=&before=` | `{ results, nextBefore }`, up to 10; empty `q` = Top stories; `before` = previous `nextBefore` (older articles) |
| POST   | `/api/analyses`                                        | analyze, or return the stored result; the body is a search result with its server `signature` (400 `INVALID_SIGNATURE` otherwise) |
| GET    | `/api/analyses?q=&sentiment=&offset=&limit=` | history: `{ items, nextOffset }` (`null` when no more)      |
| GET    | `/api/analyses/:id`                                    | detail                                                      |

Errors share one shape: `{ error: { code, message } }`.

## 6. Config (`.env`; `.env.example` lists names only)

`DATABASE_URL` (unset = the Docker Postgres at `localhost:5433`; `memory://` = PGlite in memory, for tests; else a Postgres URL, Render Postgres in production) · `LLM_PROVIDER=mock|openai` · `OPENAI_API_KEY` · `OPENAI_MODEL` · `OPENAI_TEMPERATURE` (optional) · `EXTRACTOR=mock|readability` · `NEWS_SOURCE=mock|gnews` · `GNEWS_API_KEY` · `HEADLINES_CACHE_TTL_MIN=180` · `ARTICLE_SIGNING_SECRET` (required in production) · `LLM_MAX_INPUT_CHARS=24000` · `MIN_FULLTEXT_CHARS=1200` · `MOCK_LATENCY_MS` · `PORT=3001` · `HOST=localhost` (`0.0.0.0` in production)

The defaults are full mock mode. Production sets `LLM_PROVIDER=openai`, `EXTRACTOR=readability` and `NEWS_SOURCE=gnews`.

## 7. Risks

- **GNews free tier**: 10 articles per request, 100 requests a day, a 12-hour delay and 30 days of history. Every search calls it; Top stories pages (including "Load more") are cached in memory for `HEADLINES_CACHE_TTL_MIN` minutes (default 180, 0 = off), per server instance.
- **Top stories paging**: GNews ranks top headlines rather than sorting them by time, so "Load more" (articles older than the oldest shown) can skip a few stories. Acceptable for this app.
- **Render free web service** sleeps after about 15 minutes without traffic and takes about a minute to wake, so the first request after a pause is slow. The in-memory Top stories cache and the rate-limit counters start empty after each wake or deploy.
- **Render free Postgres** is deleted about 30 days after creation (14 more days to upgrade), with no backups; then a new free database is created and the stored analyses are lost. Acceptable for a demo.
