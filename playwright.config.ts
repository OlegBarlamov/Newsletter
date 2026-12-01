import { defineConfig } from '@playwright/test';

/**
 * `npm run e2e`. Placeholder until track E adds the smoke tests under `e2e/` (and a `webServer`
 * that starts the mocked stack); `--pass-with-no-tests` keeps it green until then.
 */
export default defineConfig({
  testDir: './e2e',
});
