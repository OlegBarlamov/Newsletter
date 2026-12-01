# News Insight — Spec & Implementation Plan

> Take-home assignment, time box **3–4 hours**.
> Brief: *"Build a simple web app that lets users search for recent news articles, generate an AI summary and sentiment analysis for a selected article, and store and display the results."* TypeScript.

## 1. Scope

**Core (must ship)**
1. Search recent news by keyword across configured sources. Results are merged, de-duplicated and shown newest first.
2. Analyze a selected article on demand. The backend fetches the **full article text**, and the LLM returns a summary and a sentiment analysis as structured, validated output.
3. Store the article snapshot and its analysis in SQLite. Analyzing the same URL twice returns the stored result.
4. History view: list and detail, with filters by sentiment, source and text.
5. Runs locally with no API keys at all, using a keyless news source and a mock LLM. A real LLM is one env var away.
6. **Latest feed**: with an empty query, the search page shows "Top stories" from the static RSS feeds and the Guardian's newest articles. Bing returns nothing for an empty query.
7. **"Load more" pagination** on search and history, with a cursor contract. Search keeps a server-side snapshot of the merged list (§4).
8. **To Read list** (a deliberate extra beyond the brief): bookmark any article, then list, remove or analyze it from the To Read page. Stored by normalized URL as an article snapshot.

**Stretch, only if time allows**, in this order:
1. A Groq provider alongside Gemini.
2. A Playwright fallback for pages that only render with JavaScript.
3. An HN Algolia adapter.
4. A NewsAPI adapter.

**Out of scope**: auth and multiple users, deployment, re-analyze and delete, background jobs, getting around paywalls.

## 2. Key decisions (these also go in the README)

| Topic | Decision | Why |
|---|---|---|
| "Search" | Sources need a real query. A generic RSS adapter supports **search feeds** (a URL template with `{query}`) and **static feeds** (filtered locally). | Plain RSS has no search, so static feeds alone would make search look broken. |
| "Recent" | Default source is **Bing News RSS search**, which returned same-day results, needs no key and gives direct publisher URLs after unwrapping. The **Guardian API** is optional, enabled with a free key. Results are sorted newest first with "Load more". There is no date picker in the UI; a fixed server-side recency window (`SEARCH_MAX_AGE_DAYS`, default 30) applies to every source, because some sources (Bing) rank by relevance and would otherwise return older articles. | Free tiers of NewsAPI and GNews are delayed 12–24h, and NewsAPI's free key works only from localhost. Google News RSS is fresh, but its links are wrapped in a way that blocks full-text extraction. |
| Full text | The backend fetches the URL and runs Mozilla Readability. The Guardian returns the body directly. | The truncated `content` field ("…[+N chars]") is not enough to summarize. Sending the LLM only a URL makes it hallucinate the article. |
| Paywalls | Detect them (JSON-LD `isAccessibleForFree:false`, HTTP 401/402/403, extracted text too short). Fall back to the snippet, show a **Partial** or **Paywalled** badge, and tell the LLM the content is partial. | Be honest about what was analyzed. Never circumvent a paywall. |
| Sentiment | It measures the overall **tone of the reporting**: `positive`/`neutral`/`negative`/`mixed`, a score from -1 to 1, and a 1–2 sentence rationale grounded in the text. | The brief doesn't define sentiment, so we pick a definition and state it. |
| LLM | Behind an `LlmProvider` interface: **Gemini** (free tier) and **mock**, with **Groq** as stretch. JSON schema output, validated with zod, one retry. | Free to run, no lock-in, and deterministic tests. |
| Storage | SQLite with Drizzle. A unique, normalized URL means one analysis per article. | Zero setup, idempotent, and the LLM is never paid twice. |
| Secrets | Keys live only in a server-side `.env`, which is gitignored. `.env.example` lists names only, and the config refers to keys by env var name. | Keys never reach the browser or git. |

## 3. Architecture

```
apps/web  (Vite + React + TanStack Query + Tailwind)
   │  /api  (Vite dev proxy)
apps/api  (Fastify)
   ├─ sources/     registry ← config/sources.json ; rssAdapter ; guardianAdapter ; mockAdapter
   ├─ extraction/  safeFetch (http/https only, private-IP block, 10s timeout, 5MB cap)
   │               readability (jsdom + @mozilla/readability) ; paywall heuristics
   ├─ llm/         LlmProvider ; gemini ; mock ; prompt ; zod validation + 1 retry
   ├─ services/    searchService (parallel, allSettled, dedupe, sort)
   │               analysisService (cache-by-URL → extract → LLM → save)
   └─ db/          drizzle schema + migration (SQLite file ./data/app.db)
packages/shared   zod schemas + inferred types used by both apps
```

npm workspaces, so reviewers need no extra tooling. TypeScript strict. `npm run dev` runs both apps through `concurrently`. Vitest for tests.

## 4. Sources

```ts
interface NewsSource {
  id: string; name: string;
  search(q: { text: string; maxAgeDays: number; limit: number }, signal: AbortSignal): Promise<ArticleRef[]>;
}
interface ArticleRef {
  url: string; title: string; sourceId: string; outlet: string;
  publishedAt: string | null; snippet: string | null; fullText?: string | null;
}
```

`config/sources.json` is validated with zod at startup:

```jsonc
{
  "sources": [
    { "id": "bing", "type": "rss", "name": "Bing News", "enabled": true,
      "urlTemplate": "https://www.bing.com/news/search?q={query}&format=rss&mkt=en-US",
      "linkParam": "url" },                       // unwrap the publisher URL from this query param
    { "id": "bbc", "type": "rss", "name": "BBC World", "enabled": false,
      "feeds": ["https://feeds.bbci.co.uk/news/world/rss.xml"] },   // static feed: filtered locally by keyword
    { "id": "guardian", "type": "guardian", "name": "The Guardian", "enabled": true,
      "apiKeyEnv": "GUARDIAN_API_KEY" }           // skipped with a warning if the env var is unset
  ]
}
```

**Pagination** (`cursor`, `limit` default 10, max 50):
- The first page fetches a deeper batch per source (Bing up to 3 pages using `first=`, Guardian up to 50, the full static feed). It then merges, dedupes and sorts, and caches the snapshot in memory for about 5 minutes under a `searchId`.
- `nextCursor` encodes the `searchId` and an offset. An expired cursor returns 410, and the UI re-runs the search.
- This keeps the order consistent with no repeats, at the cost of a capped depth (about 100–150 items) and results frozen for the lifetime of the snapshot.
- An empty `q` means the **latest feed**: static feeds plus the Guardian's newest articles. Bing is skipped because it returns nothing without a query.

**Aggregation** (`GET /api/search?q=&cursor=&limit=`; the recency window comes from config, not the request):
- Query every enabled source in parallel. Each source has an 8s timeout, and `Promise.allSettled` keeps one failure from sinking the rest.
- Normalize URLs: lowercase the host and strip `utm_*`, `fbclid`, the fragment and the trailing slash.
- Dedupe, preferring the item that has `fullText`.
- Sort by `publishedAt` descending.
- Return `{ results, warnings[] }`. Each result carries `analysisId` if it was already analyzed.
- `MOCK_SOURCES=true` swaps in a fixture source for offline demos and tests.

**Known caveat**: Bing News RSS is an unofficial endpoint that returns about 12 items per query. It sits behind the interface, so it can be swapped out, and the README says so.

## 5. Analyze flow (`POST /api/analyses`, body `ArticleRef`)

```
normalize URL → already stored? → return { analysis, cached: true }
      ↓ no
content = fullText (Guardian) ?? readability(safeFetch(url)) ?? snippet   → status: full | partial | paywalled
      ↓
cap text at LLM_MAX_INPUT_CHARS (default 24k chars; recorded as inputTruncated, shown in the UI)
      ↓
LLM.analyze → zod-validate (1 retry on invalid JSON) → insert article + analysis in one transaction
      ↓
return { analysis, cached: false }
```

- **Output schema**: `{ tldr: string, keyPoints: string[3..5], sentiment: { label, score: -1..1, rationale } }`
- **Prompt**: the article is wrapped in delimiters and marked as untrusted data, not instructions. If the status is not `full`, the prompt adds "content is partial — do not infer beyond it".
- **Errors**:
  - 422 when there is no usable content
  - 502 when the LLM output is still invalid after the retry
  - 503 on a 429 or exceeded quota ("free-tier limit reached")
  - 504 on a timeout.
- **Duplicate requests**: the unique `url_normalized` constraint (insert-or-return-existing), plus the UI disabling the button while a request is in flight.

## 6. Data model (SQLite, Drizzle)

- **articles**: `id`, `url`, `url_normalized` (unique), `title`, `source_id`, `outlet`, `published_at`, `snippet`, `content_text`, `content_status`, `fetched_at`
- **analyses**: `id`, `article_id` (unique fk), `tldr`, `key_points` (JSON), `sentiment_label`, `sentiment_score`, `sentiment_rationale`, `input_truncated`, `llm_provider`, `llm_model`, `created_at`

- **reading_list**: `id`, `url_normalized` (unique), article snapshot columns, `added_at`

History search uses `LIKE` over the title and TL;DR, with filters on `sentiment_label`, `source_id` and the date. It is paginated with a keyset cursor on (`created_at`, `id`), and the To Read list works the same way on `added_at`.

## 7. API

| Method | Path | |
|---|---|---|
| GET | `/api/health` | provider and enabled sources |
| GET | `/api/sources` | for UI filters |
| GET | `/api/search?q=&cursor=&limit=` | aggregated search or latest feed, `{ results, warnings, nextCursor }`; each result carries `analysisId?` and `readingListId?` |
| POST | `/api/analyses` | analyze, or return the cached result |
| GET | `/api/analyses?q=&sentiment=&sourceId=&cursor=&limit=` | history, `{ items, nextCursor }` |
| GET | `/api/reading-list?cursor=&limit=` | To Read list, `{ items, nextCursor }` |
| PUT | `/api/reading-list` | add an ArticleRef (idempotent by normalized URL) |
| DELETE | `/api/reading-list/:id` | remove an item |
| GET | `/api/analyses/:id` | detail |

Errors share one shape: `{ error: { code, message } }`. Request and response bodies are validated with the shared zod schemas.

## 8. UI

- **Search** (`/`):
  - A query box only (no date picker; newest first plus "Load more").
  - A warnings banner.
  - Result cards showing title, outlet, relative time, snippet, an external link, and **Analyze** or **View analysis**.
  - Analyzing expands the card inline into a loading state, then shows the analysis panel.
- **Analysis panel and detail page** (`/history/:id`):
  - TL;DR, key points, a sentiment badge with a score bar, and the rationale.
  - A content badge (Full / Partial / Paywalled), plus "truncated" when it applies.
  - The model used, the analysis time, and the original link.
- **History** (`/history`): a list with a sentiment, source and text filter, kept in the URL query.
- All article and LLM text is rendered as plain text. There are clear empty, loading and error states.

## 9. Config (`.env`, never committed; `.env.example` lists names only)

`LLM_PROVIDER=mock|gemini` (later `groq`), `LLM_MODEL`, `GEMINI_API_KEY`, `GUARDIAN_API_KEY` (optional), `MOCK_SOURCES=false`, `LLM_MAX_INPUT_CHARS=24000`, `MIN_FULLTEXT_CHARS=1200`, `SEARCH_MAX_AGE_DAYS=30`, `PORT=3001`, `DATABASE_URL=./data/app.db`

## 10. Tests (Vitest, no live network)

- URL normalization and dedupe. Bing link unwrapping.
- RSS adapter on fixture XML: both template and static-feed filtering.
- Paywall and short-text heuristics on fixture HTML. The private-IP block in `safeFetch`.
- LLM output validation, including the retry on malformed output (mock provider).
- API integration through `app.inject` with in-memory SQLite, mock source and mock LLM:
  - search with one failing source returns a warning
  - analyze twice returns `cached: true`
  - history filters work.

## 11. Plan (about 3.5 h), with a commit at the end of each step

| Time | Step | Done when |
|---|---|---|
| 0:00–0:20 | **Scaffold**: monorepo, shared zod schemas, Fastify health, Vite shell, `.env.example`, `.gitignore` | `npm run dev` serves both apps |
| 0:20–1:00 | **Sources**: config loader, RSS adapter (template, static feeds, link unwrapping), Guardian adapter, mock source, aggregator, `/api/search`, and tests | A curl search returns merged, fresh results |
| 1:00–1:40 | **Extraction**: `safeFetch`, Readability, paywall heuristics, snippet fallback, and tests | Real URLs return text plus a status |
| 1:40–2:30 | **Analysis and storage**: Drizzle schema, mock and Gemini providers, prompt, validation and retry, `analysisService`, `POST` and `GET` analyses, and tests | Analyze, then analyze again returns cached |
| 2:30–3:15 | **UI**: search page, analysis panel, history and detail pages, badges, and error states | The full flow works in the browser |
| 3:15–3:45 | **README and polish**: setup in under 2 minutes, the decisions table, trade-offs, future work, how AI tools were used | A fresh clone runs with no keys |

**If behind schedule, cut in this order**: Guardian adapter → history text search (keep the filters) → the static-feed path.

## 12. Risks

- **Bing RSS** could change or rate-limit. Mitigations: it sits behind the interface, the Guardian is a second source, and there's a mock mode.
- **Readability fails on some sites** (JavaScript rendering, consent walls). The snippet fallback and badge cover it, and Playwright is a stretch item.
- **Gemini free-tier quotas and model names change.** The model is set in env, and quota errors are shown clearly. Google may use free-tier inputs to improve its products; the inputs are public news, so the risk is acceptable.
- **Publisher terms.** Full text is stored locally only, for personal summarization, and never redistributed.
