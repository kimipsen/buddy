// `npm run a11y:report`: writes the report again from the last run's `test-results/a11y/results.json`
// (report.json, report.csv, report.md), without running the check.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildReport, type ScreenResult } from './report.ts';
import { OUTPUT_DIR, writeOutputs } from './write-report.ts';

const file = join(OUTPUT_DIR, 'results.json');
let saved: { expected: string[] | null; results: ScreenResult[] };

try {
  saved = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  console.error(`No ${file}: run "npm run a11y" first.`);
  process.exit(1);
}

writeOutputs(buildReport(saved.results, saved.expected ?? undefined));
