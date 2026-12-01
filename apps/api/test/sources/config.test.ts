import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  loadSourcesConfig,
  parseSourcesConfig,
  REPO_ROOT,
  resolveSourcesConfigPath,
} from '../../src/sources/config';
import { createSourceRegistry } from '../../src/sources/registry';

const guardian = {
  id: 'guardian',
  type: 'guardian',
  name: 'The Guardian',
  apiKeyEnv: 'GUARDIAN_API_KEY',
};
const bbc = { id: 'bbc', type: 'rss', name: 'BBC', feeds: ['https://feeds.example.com/bbc.xml'] };

describe('sources config', () => {
  it('applies defaults for search settings and optional fields', () => {
    const cfg = parseSourcesConfig({ sources: [bbc] }, {});
    expect(cfg.search).toEqual({
      perSourceTimeoutMs: 8000,
      maxResultsPerSource: 50,
      maxMergedResults: 150,
    });
    expect(cfg.sources[0]).toMatchObject({ enabled: true, maxPages: 1, pageSize: 10 });
    expect(cfg.warnings).toEqual([]);
  });

  it('fails with a readable error on invalid config', () => {
    const invalid = [
      { sources: [{ ...bbc, type: 'carrier-pigeon' }] },
      { sources: [{ ...bbc, urlTemplate: 'https://x.example/?q={query}' }] }, // both feeds and template
      { sources: [{ id: 'x', type: 'rss', name: 'X' }] }, // neither
      { sources: [{ id: 'x', type: 'rss', name: 'X', urlTemplate: 'https://x.example/?q=fixed' }] },
      { sources: [{ ...guardian, apiKeyEnv: undefined }] },
      { sources: [bbc, bbc] },
    ];
    for (const raw of invalid) {
      expect(() => parseSourcesConfig(raw, {}), JSON.stringify(raw)).toThrow(
        /^Invalid sources config/,
      );
    }
    expect(() =>
      parseSourcesConfig({ sources: [{ ...bbc, urlTemplate: 'https://x/?q={query}' }] }, {}),
    ).toThrow('exactly one of "feeds" or "urlTemplate"');
    expect(() => parseSourcesConfig({ sources: [bbc, bbc] }, {})).toThrow('duplicate id "bbc"');
  });

  it('disables a source whose API key env var is unset, with a warning that has no key value', () => {
    const missing = parseSourcesConfig({ sources: [guardian, bbc] }, {});
    expect(missing.sources[0]!.enabled).toBe(false);
    expect(missing.warnings).toEqual([
      'Source "guardian" disabled: env var GUARDIAN_API_KEY is not set',
    ]);

    const present = parseSourcesConfig(
      { sources: [guardian] },
      { GUARDIAN_API_KEY: 'secret-value' },
    );
    expect(present.sources[0]!.enabled).toBe(true);
    expect(JSON.stringify(present)).not.toContain('secret-value');
  });

  it('registry builds enabled sources only, and lists every source with its enabled flag', () => {
    const cfg = parseSourcesConfig(
      { sources: [guardian, bbc, { ...bbc, id: 'off', enabled: false }] },
      {},
    );
    const registry = createSourceRegistry(cfg);
    expect(registry.sources.map((s) => [s.id, s.type])).toEqual([['bbc', 'rss']]);
    expect(registry.summaries).toEqual([
      { id: 'guardian', name: 'The Guardian', enabled: false },
      { id: 'bbc', name: 'BBC', enabled: true },
      { id: 'off', name: 'BBC', enabled: false },
    ]);
  });

  it('resolves relative paths from the repo root, not the cwd', () => {
    expect(resolveSourcesConfigPath()).toBe(join(REPO_ROOT, 'config/sources.json'));
    expect(resolveSourcesConfigPath('/abs/sources.json')).toBe('/abs/sources.json');
  });

  it('loads the shipped config/sources.json', () => {
    const cfg = loadSourcesConfig({ env: {} });
    expect(cfg.sources.map((s) => s.id)).toContain('bing');
    expect(cfg.sources.find((s) => s.id === 'guardian')?.enabled).toBe(false);
  });

  it('loads from SOURCES_CONFIG and reports unreadable files clearly', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sources-'));
    const file = join(dir, 'sources.json');
    writeFileSync(file, JSON.stringify({ sources: [bbc] }));
    expect(loadSourcesConfig({ env: { SOURCES_CONFIG: file } }).sources).toHaveLength(1);

    writeFileSync(file, '{ not json');
    expect(() => loadSourcesConfig({ env: { SOURCES_CONFIG: file } })).toThrow(
      /Could not read sources config/,
    );
  });
});
