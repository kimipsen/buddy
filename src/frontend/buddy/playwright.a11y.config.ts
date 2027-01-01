import { defineConfig, devices } from '@playwright/test';

import { DEMO_NOW } from './screenshots/demo-family';

// Automatic accessibility check of every page (`npm run a11y`, issue #379). Separate from
// playwright.config.ts so the e2e suite never runs it. It runs axe-core (WCAG 2.2 AA) against each
// page with the seeded demo family, as the documentation screenshots do, and starts the API and dev
// server itself, reusing them when they're already running.
//
// Two projects: `desktop` (1280x800) and `phone` (an iPhone 15 profile). Each has its own
// `outputDir` for Playwright's artifacts, apart from the reporter's `test-results/a11y/`, so one
// never deletes the other's files.
export default defineConfig({
  testDir: './accessibility',
  globalSetup: require.resolve('./accessibility/global-setup'),
  // The self-tests have their own config (playwright.a11y-selftest.config.ts) and need no stack.
  testIgnore: '**/selftest/**',
  outputDir: './test-results/a11y-artifacts',
  fullyParallel: true,
  // One worker: the pages share one demo family and the API's rate limits.
  workers: 1,
  retries: 0,
  // `list` for progress, and the grouped report in test-results/a11y/ (findings never fail the run).
  reporter: [['list'], ['./accessibility/reporter.ts']],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://localhost:4300',
    colorScheme: 'light',
    locale: 'en-GB',
    timezoneId: 'Europe/Copenhagen',
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'phone',
      use: {
        ...devices['iPhone 15'],
        // Emulated in Chromium (the only browser the devcontainer installs) rather than WebKit.
        defaultBrowserType: 'chromium',
      },
    },
  ],
  webServer: [
    {
      command: 'npm start',
      url: 'http://localhost:4300',
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'dotnet run --project ../../backend/buddy',
      url: 'https://localhost:7076/openapi/v1.json',
      ignoreHTTPSErrors: true,
      // Never reuse a running API by default: it would be on the real clock and the demo seed
      // fails then. BUDDY_A11Y_REUSE_API=1 is for an API started by hand with Demo__Now.
      reuseExistingServer: process.env['BUDDY_A11Y_REUSE_API'] === '1',
      timeout: 180_000,
      env: {
        // The server clock of the demo day (development-only override, Common/Time/DemoClock.cs).
        Demo__Now: DEMO_NOW.toISOString(),
        // The demo seed sends several hundred requests as one user within seconds; same larger
        // authenticated budget as playwright.screenshots.config.ts.
        RateLimiting__Authenticated__TokenLimit: '5000',
        RateLimiting__Authenticated__TokensPerPeriod: '500',
        // Every logged-out request comes from one localhost IP and shares the anonymous bucket;
        // same larger budget as playwright.config.ts.
        RateLimiting__Anonymous__TokenLimit: '1000',
        RateLimiting__Anonymous__TokensPerPeriod: '100',
        // The demo family's Mealie is local and plain http.
        Mealie__AllowHttp: 'true',
        Mealie__AllowPrivateNetworks: 'true',
      },
    },
  ],
});
