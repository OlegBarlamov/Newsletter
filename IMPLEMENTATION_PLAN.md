# Implementation Plan

How the [SPEC](./SPEC.md) gets built: a short sequential plan for one developer. Each step replaces one mock with a real implementation; the UI does not change.

## Rules

- `npm run typecheck`, `npm test`, `npm run lint` and `npx prettier --check .` pass after every step.
- Tests never call the network.
- Mocks stay selectable through env, so the app always runs offline with no keys.
- No secrets in code, tests, logs or commits; read keys from env through `config.ts`.

## Baseline (done)

- Scaffold, shared contract, full UX on mocks.
- Simplification: one news source, live search, no ingestion, in-memory repositories.

## Steps

1. **Database**
   - **Owns:** `db/`, `repositories/*.ts`, `drizzle.config.ts`.
   - **Does:** Drizzle schema for `articles` and `analyses` plus migrations (applied on startup and by `db:migrate`); the Drizzle implementations replace the in-memory ones in each `repositories/*.ts`; `createDatabase` picks postgres.js, or PGlite in memory for tests, from `DATABASE_URL`. Local development uses Postgres in Docker (`docker-compose.yml`, `npm run db:up`). Done.
   - **Done when:** analyses survive an API restart with only `npm run db:up` as setup.
2. **GNews**
   - **Owns:** `sources/gnews`.
   - **Does:** the adapter is already written; wire it via `NEWS_SOURCE=gnews` and verify with a real key.
   - **Done when:** Top stories and search show real articles; a bad key or used-up quota shows a 503 message.
3. **OpenAI and rate limit**
   - **Owns:** `llm/`, `routes/analyses.ts`.
   - **Does:** an OpenAI `LlmClient` (structured outputs with a JSON schema written for `AnalysisOutput`, checked with `parseAnalysisOutput`, one retry; 429 → 503, timeout → 504, invalid output → 502), selected with `LLM_PROVIDER=openai` (done); `@fastify/rate-limit` on `POST /api/analyses` (429).
   - **Done when:** a real article gets a real analysis; a small test with a fake OpenAI client covers retry and errors.
4. **Readability extraction** (optional; cut this first if time is short)
   - **Owns:** `extraction/`.
   - **Does:** safe fetch (http/https only, private IPs blocked after DNS and on redirects, timeout, size cap) plus Readability; only full text is summarized (Partial, Paywalled and Unreadable are stored without a summary), selected with `EXTRACTOR=readability`. Done.
   - **Done when:** real articles show Full, Partial or Paywalled correctly.
5. **Deploy and README**
   - **Owns:** `render.yaml`, `server.ts` and the static part of `app.ts`, `README.md`.
   - **Does:** Render Blueprint with one free web service and one free Postgres database; the Fastify server serves the built web app (`apps/web/dist`) with an `index.html` fallback for client-side routes; build = `npm ci && npm run build`, start = `npm start` (migrations on startup). Finalize the README (live URL, decisions, trade-offs, future work, release guide).
   - **Done when:** the public URL works end to end and a fresh clone runs in mock mode in under 2 minutes.

## Before deploying

**Keys go into `.env` locally and the Render dashboard in production, never into chats.**

1. Get a GNews API key.
2. Get the OpenAI key.
3. In Render: New → Blueprint → pick the GitHub repo. `render.yaml` creates the database and the web service and sets `DATABASE_URL` and the other settings.
4. Enter `OPENAI_API_KEY` and `GNEWS_API_KEY` when Render asks for them.
