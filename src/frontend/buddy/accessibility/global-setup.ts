import { request } from '@playwright/test';

import { API_URL, seedDemoFamily } from '../screenshots/demo-family';

// Builds a fresh demo family before any screen is checked and hands its ids to the check through
// the environment (Playwright workers inherit process.env from global setup). The same seed as the
// documentation screenshots (screenshots/global-setup.ts), so the pages show the same data. No
// teardown: the family is only read, and the next run seeds a new one.
export default async function globalSetup(): Promise<void> {
  // Flash cards are on by default and their pages are checked, so a reused API
  // (BUDDY_A11Y_REUSE_API=1) must not have Features__FlashCards=false.
  const api = await request.newContext({ baseURL: API_URL, ignoreHTTPSErrors: true });
  const features = (await (await api.get('/features')).json()) as { flashCards?: boolean };
  await api.dispose();

  if (features.flashCards !== true) {
    throw new Error(
      `The API at ${API_URL} has flash cards off. Remove Features__FlashCards=false and restart it.`,
    );
  }

  const demo = await seedDemoFamily();
  process.env['BUDDY_DEMO_FAMILY'] = JSON.stringify(demo);
}
