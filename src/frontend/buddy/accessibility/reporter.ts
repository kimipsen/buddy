// Thin Playwright adapter for the accessibility report (issue #379): maps each TestCase/TestResult
// to the plain input report.ts understands, builds the report and writes it. The grouping and the
// output formats live in report.ts, which the unit spec covers; this file only reads Playwright's
// objects. It reads no clock, so the same results always give the same files.

import type { FullConfig, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type ResultInput,
  type ScreenResult,
  SCREEN_ANNOTATION,
  buildReport,
  toScreenResult,
  blockingErrors,
} from './report.ts';
import { BLOCKING } from './blocking.ts';
import { buildScreens } from './screens';
import { OUTPUT_DIR, writeOutputs } from './write-report.ts';

export const PROJECTS = ['desktop', 'phone'] as const;
export const THEMES = ['light', 'dark'] as const;

interface ScreenAnnotation {
  screen: string;
  kind?: string;
  variant: string;
}

// The name a screen goes by in the report: `screen [variant]`, with the variant being the project
// and theme (`desktop-light`), so the same page in another theme or viewport is its own entry.
export function screenLabel(annotation: ScreenAnnotation): string {
  return `${annotation.screen} [${annotation.variant}]`;
}

// Every screen name a full run reports, for the `missing` list.
export function expectedScreens(): string[] {
  return buildScreens().flatMap((screen) =>
    PROJECTS.flatMap((project) =>
      THEMES.map((theme) => screenLabel({ screen: screen.name, variant: `${project}-${theme}` })),
    ),
  );
}

function parseAnnotation(description: string | undefined): ScreenAnnotation | null {
  if (!description) {
    return null;
  }

  try {
    const value = JSON.parse(description) as Partial<ScreenAnnotation>;

    return typeof value.screen === 'string' && typeof value.variant === 'string'
      ? { screen: value.screen, kind: value.kind, variant: value.variant }
      : null;
  } catch {
    return null;
  }
}

// The test's last attempt as input for toScreenResult. A test that never ran has no result.
export function toInput(test: TestCase, result: TestResult | undefined): ResultInput | null {
  if (!result) {
    return null;
  }

  const annotations = test.annotations.map((annotation) => {
    if (annotation.type !== SCREEN_ANNOTATION) {
      return annotation;
    }

    const parsed = parseAnnotation(annotation.description);

    return parsed ? { type: annotation.type, description: screenLabel(parsed) } : annotation;
  });

  return {
    title: test.title,
    project: test.parent.project()?.name ?? 'unknown',
    status: result.status,
    annotations,
    attachments: result.attachments.map((attachment) => ({
      name: attachment.name,
      contentType: attachment.contentType,
      body: attachment.body,
      path: attachment.path,
    })),
    errors: result.errors.map((error) => ({ message: error.message })),
  };
}

export default class A11yReporter implements Reporter {
  private suite: Suite | undefined;
  private listOnly = false;

  onBegin(_config: FullConfig, suite: Suite): void {
    this.suite = suite;
    // `--list` runs nothing, so there is nothing to report on.
    this.listOnly = process.argv.includes('--list');
  }

  printsToStdio(): boolean {
    return false;
  }

  // `failed` when a screen the check blocks on has an error (blocking.ts), so `npm run a11y` and
  // `task test:a11y` exit non-zero. The workflow also runs gate.ts, which reads the same report.
  async onEnd(): Promise<{ status: 'failed' } | void> {
    if (!this.suite || this.listOnly) {
      return;
    }

    const tests = this.suite.allTests();
    const results: ScreenResult[] = [];

    for (const test of tests) {
      const input = toInput(test, test.results[test.results.length - 1]);

      if (input) {
        results.push(toScreenResult(input, (path) => readFileSync(path, 'utf8')));
      }
    }

    // A run narrowed with -g (or a file or project filter) has fewer tests than a full one; then
    // the screens it left out are not "missing". A merge of CI shards has fewer when a shard was
    // lost, and then they are: the workflow says so with A11Y_FULL_RUN=1.
    const all = expectedScreens();
    const full = process.env['A11Y_FULL_RUN'] === '1' || tests.length === all.length;
    const expected = full ? all : undefined;
    const report = buildReport(results, expected);

    mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(
      join(OUTPUT_DIR, 'results.json'),
      JSON.stringify({ expected: expected ?? null, results }, null, 2) + '\n',
    );
    writeOutputs(report);

    if (blockingErrors(report, BLOCKING).failed) {
      return { status: 'failed' };
    }
  }
}
