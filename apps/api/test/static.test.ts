import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ErrorResponse } from '@news-insight/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';

type App = Awaited<ReturnType<typeof buildApp>>;
const config = loadConfig({ MOCK_LATENCY_MS: '0', DATABASE_URL: 'memory://' });

// A fake `apps/web/dist`.
let webDistDir: string;
beforeAll(() => {
  webDistDir = mkdtempSync(path.join(tmpdir(), 'news-insight-web-'));
  mkdirSync(path.join(webDistDir, 'assets'));
  writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><title>News Insight</title>');
  writeFileSync(path.join(webDistDir, 'assets', 'app.js'), 'console.log("app");');
});
afterAll(() => rmSync(webDistDir, { recursive: true, force: true }));

let app: App;
afterEach(() => app.close());

describe('serving the web app (webDistDir set)', () => {
  const get = async (url: string) => {
    app = await buildApp({ config, webDistDir });
    return app.inject({ method: 'GET', url });
  };

  it('serves index.html at / without caching', async () => {
    const res = await get('/');
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<title>News Insight</title>');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('serves index.html for client-side routes', async () => {
    const res = await get('/history/123');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.body).toContain('<title>News Insight</title>');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('serves hashed assets with a long cache', async () => {
    const res = await get('/assets/app.js');
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('console.log("app");');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('keeps the API routes', async () => {
    const res = await get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });

  it('keeps the JSON 404 for unknown API paths', async () => {
    const res = await get('/api/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json<ErrorResponse>().error.code).toBe('NOT_FOUND');
  });

  it('keeps the JSON 404 for unknown non-GET routes', async () => {
    app = await buildApp({ config, webDistDir });
    const res = await app.inject({ method: 'POST', url: '/history/123' });
    expect(res.statusCode).toBe(404);
    expect(res.json<ErrorResponse>().error.code).toBe('NOT_FOUND');
  });
});

describe('without webDistDir', () => {
  it('serves no web app', async () => {
    app = await buildApp({ config });
    for (const url of ['/', '/history/123', '/assets/app.js']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
      expect(res.json<ErrorResponse>().error.code).toBe('NOT_FOUND');
    }
  });
});
