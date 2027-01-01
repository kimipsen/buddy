// Writes the accessibility report files. Imports only report.ts, by its real file name, so
// `npm run a11y:report` can run it with Node directly (render-report.ts), as well as the Playwright
// reporter.

import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { type Report, toCsv, toMarkdown } from './report.ts';

export const OUTPUT_DIR = join('test-results', 'a11y');

// Writes report.json, report.csv and report.md, appends the markdown to the GitHub step summary
// when there is one and prints the short console summary. Shared with `npm run a11y:report`.
export function writeOutputs(report: Report): void {
  const markdown = toMarkdown(report);

  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(join(OUTPUT_DIR, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  writeFileSync(join(OUTPUT_DIR, 'report.csv'), toCsv(report));
  writeFileSync(join(OUTPUT_DIR, 'report.md'), markdown);

  const summaryFile = process.env['GITHUB_STEP_SUMMARY'];

  if (summaryFile) {
    appendFileSync(summaryFile, markdown + '\n');
  }

  const errors = report.groups.filter((group) => group.classification === 'error').length;
  const toJudge = report.groups.length - errors;

  console.log(
    [
      `Accessibility: ${report.screensChecked} screens checked, ${errors} errors, ${toJudge} to judge,`,
      `${report.skipped.length} skipped, ${report.failed.length} failed, ${report.missing.length} missing.`,
      `Report: ${join(OUTPUT_DIR, 'report.md')}`,
    ].join(' '),
  );
}
