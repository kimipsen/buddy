// The axe-core check of one open page (issue #379): runs axe with the WCAG tags the check covers
// and turns the result into findings through the classification in report.ts.
//
// Playwright code, so it is not imported by the unit spec (src/app/accessibility-report.spec.ts).

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { type AxeResults, type Finding, findingsFromAxe } from './report';

// WCAG 2.0 to 2.2 level A and AA, plus axe's best practices (which report as "to judge").
export const AXE_TAGS: readonly string[] = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
  'best-practice',
];

// Runs axe against the page. Injected in the self-tests so the failure path can be exercised.
// `include` is the CSS selector of the part to check; the whole page without one.
export type Analyze = (page: Page, include?: string) => Promise<AxeResults>;

export const analyzeWithAxe: Analyze = async (page, include) => {
  const builder = new AxeBuilder({ page }).withTags([...AXE_TAGS]);

  return (include === undefined ? builder : builder.include(include)).analyze();
};

// Transitions and animations would let axe read colours mid-fade (a false contrast failure).
const NO_MOTION_CSS =
  '*, *::before, *::after { transition: none !important; animation: none !important; }';

export interface CheckOptions {
  analyze?: Analyze;
  include?: string;
}

export interface CheckResult {
  findings: Finding[];
  // axe's own output without `passes` and `inapplicable`: what the reporter reads from the
  // `a11y-findings` attachment.
  axe: AxeResults;
}

// A throw from axe (or from the injected `analyze`) is a failure of the screen, never an empty
// result: a screen that could not be checked must not look clean.
export async function checkPageWithResults(
  page: Page,
  { analyze = analyzeWithAxe, include }: CheckOptions = {},
): Promise<CheckResult> {
  await page.addStyleTag({ content: NO_MOTION_CSS });

  let results: AxeResults;

  try {
    results = await analyze(page, include);
  } catch (error) {
    throw new Error(`axe could not check the page: ${(error as Error).message}`, { cause: error });
  }

  return {
    findings: findingsFromAxe(results),
    axe: {
      testEngine: results.testEngine,
      violations: results.violations ?? [],
      incomplete: results.incomplete ?? [],
    },
  };
}

export async function checkPage(page: Page, options: CheckOptions = {}): Promise<Finding[]> {
  return (await checkPageWithResults(page, options)).findings;
}
