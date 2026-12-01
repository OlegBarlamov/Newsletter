# Implementation Plan

How the [SPEC](./SPEC.md) is built by several agents working in parallel. Each **track** is one agent working in its own git worktree and branch (`track/<id>-<name>`). A coordinator (you, or a lead agent) merges the tracks.

## Overview

```
Wave 0a  Contracts (1 agent, ~30 min)       interfaces, schemas, deps, skeleton, factories
           │
Wave 0b  M-API ∥ M-Web (2 agents, ~1 h)     full UX end to end on mocked data
           │  ◆ UX sign-off by you (click through the mocked app)
Wave 1   A DB ∥ B GNews ∥ C OpenAI ∥ D Extraction ∥ F Vercel ∥ E e2e (optional)
           │  each replaces one mock with a real implementation; merge order A → B → C → D → F → E
Wave 2   G Ingestion + DB-first search  ∥  R Review of wave 1
           │
Wave 3   H Deploy + README (1 agent + you)
```

**Why it parallelizes cleanly:**

- Wave 0a freezes every contract and **installs every dependency up front**, so no later track edits `package.json` or the lockfile.
- Wave 0b delivers the **whole UX on mocks**, so the product is reviewable early. After that, every later track only swaps one mock behind its factory, and the UI doesn't change.
- Each concern has its own folder and factory (`db/index.ts`, `llm/index.ts`, …), and `compose.ts` already calls them, so no track edits shared wiring.

## Rules for every track

- Change only the files your track **owns**. If you need a change to a contract, stop and report it to the coordinator; don't edit shared files.
- Done means `npm run typecheck`, `npm test`, `npm run lint` and `npx prettier --check .` all pass.
- Tests never call the network: use fixtures, the mocks and PGlite.
- Keep mocks as selectable implementations, so the app still runs offline with no keys. The exceptions are the in-memory repositories (PGlite replaces them) and the mock ingestion and search (G replaces them).
- No secrets in code, tests, logs or commits. Read keys from env through `config.ts`.
- One commit per track, written in the imperative ("Add GNews adapter"). Rebase on `main` before handing over.
- Final report: what changed, test counts, any deviations from the contract, and open issues.

## Baseline (done)

- Scaffold, real RSS search, UI, mock analysis, in-memory repositories (`f1d7fcf`).
- The To Read list has been removed.

## Wave 0a — Contracts (single agent)

**Owns:** shared files: `package.json` and the lockfile, `config.ts`, `.env.example`, `packages/shared`, `repositories/types.ts`, `compose.ts`, `app.ts`. It's the only track allowed to touch them.

1. **Dependencies** (install all of them now):
   - api: `drizzle-orm`, `@electric-sql/pglite`, `postgres`, `openai`, `@mozilla/readability`, `jsdom`, `@fastify/rate-limit`
   - dev: `drizzle-kit`, `@types/jsdom`, `@playwright/test`
2. **Config**: every key from SPEC §6, with defaults that mean full mock mode (`LLM_PROVIDER=mock`, `EXTRACTOR=mock`, `MOCK_SOURCES=true`).
3. **Shared schemas** (the API contract; this is all M-Web needs):
   - `SourceSummary.status`: `{ lastFetchedAt, lastStatus: 'ok'|'error'|'skipped'|null, lastItems, lastError }`
   - `RefreshResponse`: `{ sources: [{ id, status, items, error? }] }`
   - `SearchResponse`: `{ results, warnings, nextCursor }`, with stateless cursors (remove 410 `CURSOR_EXPIRED`)
   - Error codes: `NO_CONTENT` (422), `LLM_INVALID_OUTPUT` (502), `LLM_UNAVAILABLE` (503), `LLM_TIMEOUT` (504), `RATE_LIMITED` (429), `UNAUTHORIZED` (401)
4. **Interfaces**:
   ```ts
   interface LlmClient { provider: string; model: string;
     analyze(i: { title: string; text: string; contentStatus: ContentStatus }, signal?: AbortSignal): Promise<AnalysisOutput> }
   interface ContentExtractor {   // throws ApiError(422) when there is no usable text
     extract(a: ArticleRef, signal?: AbortSignal): Promise<{ text: string; status: ContentStatus }> }
   interface IngestService { refresh(opts: { force?: boolean }): Promise<RefreshResponse>; status(): Promise<SourceSummary[]> }
   interface SearchService { search(q: { q: string; cursor?: string; limit: number }): Promise<SearchResponse> }
   // repositories/types.ts
   ArticleRecord: + sortAt; contentText/contentStatus nullable (null until analyzed)
   ArticleRepository: + insertManyIgnoreExisting(a: NewArticle[]): Promise<number>
                      + search(f: { q?: string; since: string }, p: PageRequest): Promise<Page<ArticleRecord>>
                      + pruneUnanalyzed(before: string): Promise<number>
   SourceStatusRepository { list(): Promise<SourceStatusRecord[]>; upsert(r: SourceStatusRecord): Promise<void> }
   ```
5. **Skeleton**:
   - Folders `db/`, `llm/`, `extraction/`, `ingest/`, `search/`, each with an `index.ts` factory that chooses an implementation from config. Stubs are fine; M-API fills them in.
   - `compose.ts` builds all the dependencies, and both `server.ts` and the future Vercel entry use it.
   - `test/helpers/repos.ts` provides `createTestRepositories()`.
   - The in-memory repositories implement the new methods simply (substring search).
6. **Route stubs** matching SPEC §5 (`/api/feed/refresh`, `/api/cron/refresh`, the new `/api/sources` shape), returning `501` until M-API implements them.
7. **Scripts** (root `package.json`): `db:generate`, `db:migrate`, `vercel-build`, `e2e`. Placeholders are fine.

**Done when:** all checks pass, the contracts are on `main`, and M-API and M-Web can start without touching shared files.

## Wave 0b — Full UX on mocks (two agents in parallel)

**M-API — mock backend**

- **Owns:** `apps/api/src/{llm,extraction,ingest,search,services,sources/fixture,routes}/**` (but not `routes/analyses.ts`'s rate limit, which is C's), plus the API tests.
- **`FixtureSource`**: about 40 articles with timestamps relative to now, spread over 3 outlets. It supports both search and the latest feed.
- **`MockIngestService`**: in memory. It returns per-source results with a simulated delay, enforces `REFRESH_COOLDOWN_MIN` (it reports `skipped`), and one fixture source always fails.
- **`MockSearchService`**: in memory over the fixtures. Substring match, keyset cursor, newest first. A query with few hits simulates a live fetch, which adds fixture items.
- **`MockLlmClient`**: the current lexicon logic, deterministic.
- **`MockExtractor`**: sets the status from the URL (see the scenarios below).
- **`DefaultAnalysisService`** (the real composition, written once): stored result → extract → cap input → LLM → `saveAnalysis`. Then delete `MockAnalysisService`.
- **Routes:** implement every endpoint in SPEC §5:
  - `/api/feed/refresh` with the cooldown
  - `/api/cron/refresh` with the `CRON_SECRET` check (401 without it)
  - `/api/sources` with status
  - the stateless search
- **Delete** `searchSnapshotCache` and `searchPagination`. The real RSS sources and aggregator stay in place, unused, until G.
- **Mock scenarios** (deterministic; list them in the README):

  | Trigger                  | Result                                   |
  | ------------------------ | ---------------------------------------- |
  | query contains `fail`    | a source warning                         |
  | query contains `quota`   | the warning "GNews daily limit reached"  |
  | query contains `rare`    | few results, then a simulated live fetch |
  | URL path `/paywall/`     | Paywalled badge                          |
  | URL path `/longread/`    | truncated                                |
  | article with no snippet  | 422                                      |
  | URL path `/llm-quota/`   | 503                                      |
  | URL path `/llm-timeout/` | 504                                      |
  | URL path `/llm-invalid/` | 502                                      |

  The fixtures include at least one article for each URL scenario, so every state can be clicked through.

**M-Web — complete UI against the contract**

- **Owns:** `apps/web/**`.
- **Top stories**: "Updated X ago" from `/api/sources`, and a **Refresh** button. Refresh shows a per-source summary (ok, skipped or error), and the button is disabled while a refresh runs or a cooldown applies.
- **Search**: debounced input, warnings banner, stateless "Load more". Remove the 410 and "restart search" logic.
- **Analyze**: inline loading, then the analysis panel (TL;DR, key points, sentiment badge with a score bar, rationale, content badge, "truncated" note, model). Each error code gets a clear message: 422, 429, 502, 503 and 504.
- **History and detail**: filters kept in the URL, plus empty and error states.
- For the Refresh summary, either show it inline or restore `ToastProvider` and `lib/toast.ts` from `f1d7fcf`.
- Component tests use mocked fetch that matches the shared schemas.

**Done when:** after merging M-API and then M-Web, `npm install && npm run dev` with no `.env` lets you click through **every** scenario: Top stories → Refresh (including the cooldown and the failing source) → search (`ai`, `fail`, `quota`, `rare`) → Load more → analyze each URL scenario → analyze again (`cached`) → history filters → detail.

**◆ UX sign-off.** You click through the mocked app and request changes **before** wave 1. UI changes after this point are bug fixes only.

## Wave 1 — replace the mocks (up to six tracks in parallel)

| Track                  | Owns                                                                                                                   | Replaces → delivers                                                                                                                                                                                                                                                                                                                                                                   | Done when                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **A — DB**             | `db/**`, `repositories/**`, `test/repositories/**`, `test/helpers/repos.ts`, `docker-compose.yml`, `drizzle.config.ts` | In-memory → Drizzle and Postgres. Schema from SPEC §4 (generated `search_tsv` with a GIN index, index on `(sort_at, id)`) and migrations. The client picks PGlite or postgres.js from `DATABASE_URL`. Repositories include a keyset `search` with `websearch_to_tsquery`. Contract tests run on PGlite. **Delete the in-memory repositories.** Real `db:*` scripts.                   | Contract tests pass on PGlite; analyses survive a restart with no setup; Docker Compose with `DATABASE_URL` also works |
| **B — GNews**          | `sources/**` (except `fixture/`), `test/sources/**`, `config/sources.json`                                             | GNews adapter (search and top headlines; quota and rate-limit errors become a `SourceError` with a friendly message) with fixture tests. **Delete the Guardian adapter.** Bing set to `maxPages: 1`.                                                                                                                                                                                  | Adapter tests pass against fixtures; the config validates; there are no Guardian references                            |
| **C — OpenAI**         | `llm/openai*.ts`, `test/llm/**`, the rate limit on `routes/analyses.ts`                                                | `MockLlmClient` → an OpenAI `LlmClient` (structured outputs from the zod schema, one retry; 429 → 503, timeout → 504, invalid output → 502), selected with `LLM_PROVIDER=openai`. `@fastify/rate-limit` on `POST /api/analyses` (429).                                                                                                                                                | Tests with a fake OpenAI client (valid, invalid then valid, 429, timeout) pass; the rate limit is tested               |
| **D — Extraction**     | `extraction/**` (except `mockExtractor.ts`), `test/extraction/**`                                                      | `MockExtractor` → `safeFetch` (http/https only, private and link-local IPs blocked after DNS resolution and on every redirect, 10 s timeout, 5 MB cap) plus a `ReadabilityExtractor` (paywall when JSON-LD has `isAccessibleForFree:false`, on 401/402/403, or when the text is shorter than `MIN_FULLTEXT_CHARS`; falls back to the snippet), selected with `EXTRACTOR=readability`. | Fixture HTML tests cover full, partial, paywalled and the private-IP block                                             |
| **F — Vercel**         | `vercel.json`, `api/**` (function entry at the repo root), `apps/api/src/vercel.ts`                                    | A function that wraps `buildApp` through `compose.ts`. Rewrites `/api/*` → function and SPA fallback → `index.html`; `maxDuration`; `crons: [{ path: "/api/cron/refresh", schedule: "0 6 * * *" }]`; build = `db:migrate` + web build. A short note on findings (bundle size with jsdom, cold start).                                                                                 | `npx vercel build` (or an equivalent local bundle) succeeds; the function answers `/api/health`                        |
| **E — e2e** (optional) | `e2e/**`, `playwright.config.ts`                                                                                       | A Playwright smoke test of the wave 0b click-through, running against the mocked stack. It becomes the regression net for waves 1–3.                                                                                                                                                                                                                                                  | `npm run e2e` passes locally in mock mode                                                                              |

**Merge order: A → B → C → D → F → E.** A goes first because the others' tests then run on PGlite after rebasing. The coordinator rebases each branch on `main`, runs all the checks (and E's e2e once it exists), and merges.

## Wave 2

**G — Real ingestion and database-first search** (one agent; needs A and B)

- **Owns:** `ingest/**`, `search/**`, `routes/search.ts`, `routes/feed.ts`, `services/articleFlags.ts`, `sources/aggregator.ts`, and the API search tests.
- **Ingestion** (replaces `MockIngestService`): `refresh` runs every latest-capable source in parallel and skips any source within the cooldown unless `force` is set. It calls `insertManyIgnoreExisting`, upserts `source_status`, and prunes with `pruneUnanalyzed`.
- **Search** (replaces `MockSearchService`): full-text search in the database. On page 1 with fewer than `SEARCH_MIN_RESULTS` matches, fetch live from the search-capable sources, insert, and run the query again; failures become `warnings`. The cursor is `(sortAt, id)` in base64url.
- **Offline mode**: `MOCK_SOURCES=true` now means the real ingestion and search run over `FixtureSource`. Delete the mock services and the old `MockSearchService`/`mockArticles`.
- **Done when**: a repeated search makes no source calls (asserted with a spy source); a rare query triggers one live fetch; paging is stable across a rebuilt app; cron without the secret returns 401; a refresh within the cooldown is skipped; the e2e test still passes.

**R — Review** (one agent, read-only, in parallel with G): a correctness and security review of the merged wave 1 code (`/code-review`). It reports findings to the coordinator and does not fix anything.

## Wave 3 — H: deploy and README (one agent and you)

**You do these first. Keys go into env files and the Vercel dashboard, never into agent chats.**

1. Get a GNews API key.
2. Get the OpenAI key (provided by them).
3. Create the Vercel project from the GitHub repo and add Neon through the integration.
4. Generate a `CRON_SECRET` with `openssl rand -hex 32` and set it in Vercel env.
5. Set `LLM_PROVIDER=openai`, `EXTRACTOR=readability`, `MOCK_SOURCES=false`, `OPENAI_MODEL`, `OPENAI_API_KEY` and `GNEWS_API_KEY`.

**The agent:**

- Fixes any deploy issues and runs migrations.
- Smoke-tests the live URL with the same click-through as wave 0b, against real data.
- Triggers the cron route and checks `source_status`.
- Finalizes the README: setup, live URL, mock scenarios, decisions, trade-offs, future work, how AI tools were used.

**Done when:** the public URL works end to end and a fresh clone runs in mock mode in under 2 minutes.

## If time runs short

Cut in this order: **E** → **D** (use snippets only, marked Partial) → **R** → **B** (keep Bing and RSS). Never cut 0a, 0b, A, C, G or H.

## Agent kickoff prompt (template)

> You are track **<ID — name>** of IMPLEMENTATION_PLAN.md in this repo. Read SPEC.md and the "Rules for every track" and "<your track>" sections of IMPLEMENTATION_PLAN.md. Work only in the files your track owns, deliver what the plan lists, meet its "done when", make one commit, and report back as the rules describe. If a contract blocks you, stop and report; do not edit shared files.
