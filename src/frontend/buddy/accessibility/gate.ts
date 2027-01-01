// `npm run a11y:gate [report.json] [--blocking=all|name,name]`: fails (exit 1) when the report has
// an error on a screen the check blocks on (blocking.ts), or cannot be judged at all. Run by the
// accessibility workflow after the report is uploaded, so it does not depend on what
// `playwright merge-reports` does with a reporter's status.
//
// Plain Node (type stripping): this file and what it imports use `.ts` extensions and no enums,
// namespaces or parameter properties. `--blocking` replaces blocking.ts, for the self-tests.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BLOCKING } from './blocking.ts';
import { HOW_TO_FIX, blockingErrors, blockingLines, reportProblem } from './report.ts';
import type { Blocking, Report } from './report.ts';

const args = process.argv.slice(2);
const override = args.find((arg) => arg.startsWith('--blocking='))?.slice('--blocking='.length);
const path =
  args.find((arg) => !arg.startsWith('--')) ?? join('test-results', 'a11y', 'report.json');

function fail(reason: string): never {
  console.error(`Accessibility gate: ${reason}`);
  process.exit(1);
}

function blockingFrom(value: string | undefined): Blocking {
  if (value === undefined) {
    return BLOCKING;
  }

  return value === 'all' ? 'all' : value.split(',').filter((name) => name.length > 0);
}

let text: string;

try {
  text = readFileSync(path, 'utf8');
} catch {
  fail(`no report at ${path}; run the check first (task test:a11y).`);
}

if (text.trim().length === 0) {
  fail(`${path} is empty.`);
}

let data: unknown;

try {
  data = JSON.parse(text);
} catch {
  fail(`${path} is not valid JSON (truncated?).`);
}

const problem = reportProblem(data);

if (problem !== null) {
  fail(`${path}: ${problem}.`);
}

const report = data as Report;
const blocking = blockingFrom(override);
const result = blockingErrors(report, blocking);

console.log(blockingLines(report, blocking).join('\n'));

if (result.failed) {
  console.error(HOW_TO_FIX);
  process.exit(1);
}
