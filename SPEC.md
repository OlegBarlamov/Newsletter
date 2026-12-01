# News Insight — Spec

> **Brief:** search recent news through a public API, pick an article, get an **OpenAI** summary and a sentiment label, **store** the results in a database and **show** them all. It must be hostable on **Vercel or another free host**. Expected effort is 1–3 hours. Stack: TypeScript.
>
> How the work is split and run: [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md).

## 1. Scope

**In scope**
1. **Top stories**: the latest stored articles. They are ingested daily by cron, or on demand with a Refresh button.
2. **Search**: full-text search over the stored articles first. If there are too few matches, fetch live from the sources and store the results.
3. **Analyze** an article: extract its full text, then OpenAI returns a summary (TL;DR and key points) and sentiment as validated structured output.
4. **Store** articles and analyses in Postgres. Analyzing the same URL again returns the stored result.
5. **History**: every analysis, with text, sentiment and source filters, plus a detail page.
6. **Mock mode** (the default): the full UX runs locally with no keys and no setup. It uses fixture sources, a mock extractor and a mock LLM, with deterministic scenarios for every state (paywall, LLM errors, source warnings). Real implementations are switched on through env.

**Out of scope:** reading or bookmark lists, auth and multiple users, re-analyzing and deleting analyses, queues or workers, per-query caching, getting around paywalls.

## 2. Key decisions

| Topic | Decision | Why |
|---|---|---|
| Hosting | **Vercel Hobby**. The web app is static (Vite). The API is one Vercel Function that wraps the Fastify app. | Free, it's the host the brief names, and it has built-in cron. |
| Database | **Postgres** through Drizzle. **Neon** in production (through the Vercel integration); **PGlite** (embedded) locally and in tests. A Docker Compose Postgres is optional. | One engine and one repository implementation. No setup, and no Docker in CI. |
| Ingestion | `refreshFeeds()` runs from a **Vercel Cron job once a day** and from the **Refresh button**, with a per-source cooldown (15 min). | Enough freshness for a demo, and the button can't hammer the sources. |
| Search | **Database first**: Postgres full-text search within a 30-day window. On page 1, if there are fewer than 10 matches, fetch live (GNews, Bing), upsert, and run the query again. | Most searches cost no source calls, and the stored set of articles grows with use. |
| Pagination | Stateless **keyset cursors** on (`sort_at`, `id`). | Works on serverless and is stable while new rows arrive. |
| Sources | **GNews** (search and top headlines). A **generic RSS adapter**: Bing News search feed (no key) and the BBC and NPR feeds, which are config entries rather than code. A **fixture source** for offline mode. | Two adapters cover everything; the app still works without keys. |
| Quotas | A source's quota or rate-limit error becomes a **warning**; the other sources keep answering. | Degrades gracefully with no budget-tracking code. |
| LLM | **OpenAI** structured outputs (JSON schema), then zod validation and one retry. The model comes from env. A mock is used for dev and tests. | Required by the brief, and no hand-parsing of JSON. |
| Sentiment | The tone of the reporting: `positive`, `neutral`, `negative` or `mixed`, a score from -1 to 1, and a one- or two-sentence rationale. | The brief doesn't define sentiment, so we state a definition. |
| Full text | Fetch the page safely (http/https only, private IPs blocked, timeout, size cap), then Readability. Fall back to the snippet and mark the result **Partial** or **Paywalled**. | Summarizing a snippet isn't useful. Paywalls are never circumvented. |
| Abuse and cost | Per-IP rate limit on analyze, an input-size cap, and stored results for already-analyzed URLs. | A public URL would otherwise spend our OpenAI key. |
| Secrets | Server env only. `.env.example` lists names only. The cron endpoint checks the `CRON_SECRET` Bearer token. | Keys never reach the browser, git or logs. |

## 3. Architecture

```
apps/web     Vite + React + TanStack Query; static on Vercel
apps/api     Fastify (buildApp) → Vercel Function | local server
  sources/     NewsSource: rss, gnews, fixture
  ingest/      refreshFeeds(): sources → articles; cooldown; source_status
  search/      DB-first full-text search, live fallback, keyset paging
  extraction/  ContentExtractor: safeFetch + Readability → snippet fallback
  llm/         LlmClient: openai | mock; prompt; zod + retry
  services/    AnalysisService: stored result → extract → LLM → save
  db/          Drizzle schema, migrations, client (PGlite | postgres.js)
packages/shared  zod schemas + types (API contract)
```

**Analyze flow:** normalize the URL → return the stored analysis if there is one → extract content (sets the status: full, partial or paywalled) → cap the input → send to the LLM and validate (one retry) → save the article and analysis in one transaction.

- **Prompt**: the article goes inside delimiters as untrusted data. When the content is partial, the prompt says "do not infer beyond it".
- **Errors**:
  - 422: no usable content
  - 502: the output is still invalid
  - 503: LLM quota or rate limit
  - 504: timeout

## 4. Data model (Postgres)

- `articles`: `id`, `url`, `url_normalized` (unique), `title`, `source_id`, `outlet`, `published_at`, `sort_at`, `snippet`, `content_text?`, `content_status?`, `fetched_at`.
  - `search_tsv`: generated from title and snippet, with a GIN index.
  - Index on (`sort_at`, `id`).
- `analyses`: `id`, `article_id` (unique, foreign key), `tldr`, `key_points` (jsonb), `sentiment_label`, `sentiment_score`, `sentiment_rationale`, `input_truncated`, `llm_provider`, `llm_model`, `created_at`.
- `source_status`: `source_id` (primary key), `last_fetched_at`, `last_status`, `last_items`, `last_error`.

Retention: ingestion prunes articles older than 30 days that have no analysis.

## 5. API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | LLM provider, source status |
| GET | `/api/sources` | for filters and "updated X ago" |
| GET | `/api/search?q=&cursor=&limit=` | `{ results, warnings, nextCursor }`; an empty `q` means Top stories |
| POST | `/api/feed/refresh` | Refresh button; cooldown; per-source summary |
| GET | `/api/cron/refresh` | Vercel Cron; `Bearer $CRON_SECRET` |
| POST | `/api/analyses` | analyze, or return the stored result; rate-limited |
| GET | `/api/analyses?q=&sentiment=&sourceId=&cursor=&limit=` | history |
| GET | `/api/analyses/:id` | detail |

Errors share one shape: `{ error: { code, message } }`.

## 6. Config (`.env`; `.env.example` lists names only)

`DATABASE_URL` (unset = PGlite at `./data/pglite`) · `LLM_PROVIDER=mock|openai` · `EXTRACTOR=mock|readability` · `MOCK_SOURCES=true|false` · `OPENAI_API_KEY` · `OPENAI_MODEL` · `GNEWS_API_KEY` · `CRON_SECRET` · `REFRESH_COOLDOWN_MIN=15` · `SEARCH_MIN_RESULTS=10` · `SEARCH_MAX_AGE_DAYS=30` · `LLM_MAX_INPUT_CHARS=24000` · `MIN_FULLTEXT_CHARS=1200` · `PORT=3001`

The defaults are full mock mode. Production sets `LLM_PROVIDER=openai`, `EXTRACTOR=readability` and `MOCK_SOURCES=false`.

## 7. Risks

- **Bing RSS** is unofficial and may block datacenter IPs. GNews is the main search source.
- **The GNews free tier** returns 10 articles per request and may be delayed. The RSS feeds provide most of the stored articles.
- **Vercel Function limits** (duration, bundle size with jsdom). Set `maxDuration`; the fallback is Render with Docker.
- **The per-IP rate limit only counts per instance on serverless.** That's acceptable for a demo.
- **A rare query re-fetches on every search.** GNews's quota bounds this; a per-query cooldown is the next step.
