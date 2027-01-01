import { defineConfig, devices } from '@playwright/test';

// Self-tests of the accessibility check (`npm run a11y:selftest`): they run the check's own helpers
// against small fixture pages and need no API, dev server or demo family. Its own `outputDir`
// keeps it from deleting the check's artifacts (playwright.a11y.config.ts).
export default defineConfig({
  testDir: './accessibility',
  testMatch: /.*\.selftest\.ts$/,
  outputDir: './test-results/a11y-selftest',
  fullyParallel: true,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'phone',
      use: { ...devices['iPhone 15'], defaultBrowserType: 'chromium' },
    },
  ],
});
