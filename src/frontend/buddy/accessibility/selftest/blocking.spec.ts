import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BLOCKING } from '../blocking';
import { expectedScreens, screenLabel } from '../reporter';
import {
  type Blocking,
  type Finding,
  type Report,
  type ScreenResult,
  KNOWN_SKIPS,
  baseName,
  blockingErrors,
  blockingLines,
  buildReport,
  toMarkdown,
  unknownBlocking,
} from '../report';
import { EXPECTED_SKIPS, buildScreens } from '../screens';

// The rules for which screens fail the check (blocking.ts, gate.ts), without a browser or a stack:
// pure cases on blockingErrors, and the real gate.ts spawned against fixture report.json files.

const VARIANTS = ['desktop-light', 'desktop-dark', 'phone-light', 'phone-dark'] as const;

function error(overrides: Partial<Finding> = {}): Finding {
  return {
    classification: 'error',
    rule: 'color-contrast',
    impact: 'serious',
    target: '#a',
    help: 'Contrast',
    helpUrl: '',
    detail: 'contrast ratio: 2.56',
    ...overrides,
  };
}

const toJudge = (): Finding => error({ classification: 'to-judge', rule: 'region' });

// A result per variant of each screen; `patch` changes one (or returns null to leave it out).
function results(
  names: readonly string[],
  patch: (screen: string, variant: string) => Partial<ScreenResult> | null = () => ({}),
): ScreenResult[] {
  return names.flatMap((name) =>
    VARIANTS.flatMap((variant): ScreenResult[] => {
      const changes = patch(name, variant);

      return changes === null
        ? []
        : [
            {
              screen: screenLabel({ screen: name, variant }),
              project: variant.split('-')[0]!,
              status: 'passed',
              findings: [],
              ...changes,
            },
          ];
    }),
  );
}

function labelsOf(names: readonly string[]): string[] {
  return names.flatMap((name) => VARIANTS.map((variant) => screenLabel({ screen: name, variant })));
}

// A full run of `names`.
function fullRun(
  names: readonly string[],
  patch?: (screen: string, variant: string) => Partial<ScreenResult> | null,
): Report {
  return buildReport(results(names, patch), labelsOf(names));
}

const failsOn = (report: Report, blocking: Blocking): boolean =>
  blockingErrors(report, blocking).failed;

test.describe('which findings fail', () => {
  const only = (name: string, variant: string) => (screen: string, v: string) =>
    screen === name && v === variant ? { findings: [error()] } : {};

  test('an error on a clean screen fails', () => {
    const report = fullRun(['a', 'b'], only('a', 'desktop-dark'));
    const result = blockingErrors(report, ['a']);

    expect(result.failed).toBe(true);
    expect(result.failing.map((group) => group.rule)).toEqual(['color-contrast']);
    expect(result.reported).toEqual([]);
  });

  test('an error on a screen that is not clean yet is only reported', () => {
    const report = fullRun(['a', 'b'], only('b', 'phone-light'));
    const result = blockingErrors(report, ['a']);

    expect(result.failed).toBe(false);
    expect(result.failing).toEqual([]);
    expect(result.reported).toHaveLength(1);
  });

  test('a group on a clean and a not clean screen fails, and the output names the clean one', () => {
    const report = fullRun(['a', 'b'], (screen, variant) =>
      variant === 'phone-dark' ? { findings: [error()] } : {},
    );
    const lines = blockingLines(report, ['a']).join('\n');

    expect(failsOn(report, ['a'])).toBe(true);
    expect(lines).toContain('on a (phone-dark)');
    expect(lines).not.toContain('b (phone-dark)');
  });

  test("'all' blocks every screen", () => {
    const report = fullRun(['a', 'b'], only('b', 'desktop-light'));

    expect(failsOn(report, 'all')).toBe(true);
    expect(failsOn(report, [])).toBe(false);
  });

  test('"to judge" never fails', () => {
    const report = fullRun(['a'], () => ({ findings: [toJudge()] }));

    expect(failsOn(report, 'all')).toBe(false);
    expect(failsOn(report, ['a'])).toBe(false);
    expect(blockingErrors(report, ['a']).reported).toEqual([]);
  });

  test('an error in any one variant of a clean screen fails', () => {
    for (const variant of VARIANTS) {
      expect(failsOn(fullRun(['a'], only('a', variant)), ['a'])).toBe(true);
    }
  });

  test('a clean blocked screen, in no group, passes', () => {
    const report = fullRun(['a', 'b']);

    expect(report.groups).toEqual([]);
    expect(report.screens).toContain('a [desktop-light]');
    expect(failsOn(report, ['a'])).toBe(false);
  });

  test('the empty list never fails', () => {
    expect(
      failsOn(
        fullRun(['a'], () => ({ findings: [error()] })),
        [],
      ),
    ).toBe(false);
  });
});

test.describe('screens that were not checked', () => {
  test('a failed variant of a blocked screen fails', () => {
    const report = fullRun(['a', 'b'], (screen, variant) =>
      screen === 'a' && variant === 'phone-light' ? { status: 'failed', failure: 'Timed out' } : {},
    );

    expect(blockingErrors(report, ['a']).unchecked).toEqual(['a [phone-light]: failed: Timed out']);
    expect(failsOn(report, ['a'])).toBe(true);
    expect(failsOn(report, ['b'])).toBe(false);
  });

  test('a missing variant of a blocked screen fails', () => {
    const report = fullRun(['a', 'b'], (screen, variant) =>
      screen === 'a' && variant === 'desktop-dark' ? null : {},
    );

    expect(report.missing).toEqual(['a [desktop-dark]']);
    expect(blockingErrors(report, ['a']).unchecked).toEqual([
      'a [desktop-dark]: missing: no result',
    ]);
    expect(failsOn(report, ['b'])).toBe(false);
  });

  test('a skipped variant of a blocked screen fails', () => {
    const report = fullRun(['a'], (screen, variant) =>
      variant === 'phone-dark'
        ? { status: 'skipped', skipReason: 'The overlay is not shown on a phone' }
        : {},
    );

    expect(failsOn(report, ['a'])).toBe(true);
    expect(blockingErrors(report, ['a']).unchecked[0]).toContain('skipped');
  });

  test('a blocked screen absent from the screens of a full report fails', () => {
    const base = fullRun(['a', 'b']);
    // expected names it, but nothing says it ran and `missing` forgot it.
    const report: Report = {
      ...base,
      screens: base.screens.filter((s) => !s.startsWith('a ')),
      missing: [],
    };

    expect(blockingErrors(report, ['a']).unchecked).toHaveLength(4);
    expect(failsOn(report, ['a'])).toBe(true);
  });

  test("'all' fails on the whole missing list", () => {
    const lost = buildReport(results(['a']), labelsOf(['a', 'b']));

    expect(lost.missing).toHaveLength(4);
    expect(blockingErrors(lost, 'all').unchecked).toHaveLength(4);
    expect(failsOn(lost, ['a'])).toBe(false);
  });

  test('the known Keycloak skips do not fail', () => {
    const names = ['a', 'keycloak-register', 'keycloak-reset-password'];
    const report = fullRun(names, (screen) =>
      screen.startsWith('keycloak-') ? { status: 'skipped', skipReason: 'No link' } : {},
    );

    expect(report.skipped).toHaveLength(8);
    expect(failsOn(report, 'all')).toBe(false);
    expect(failsOn(report, names)).toBe(false);
  });

  test('an unknown skip still fails', () => {
    const report = fullRun(['a', 'keycloak-login'], (screen) =>
      screen === 'keycloak-login' ? { status: 'skipped', skipReason: 'No link' } : {},
    );

    expect(failsOn(report, 'all')).toBe(true);
  });

  test('a partial run is not judged on what it never ran', () => {
    const partial = buildReport(results(['a']));

    expect(partial.full).toBe(false);
    expect(partial.expected).toBeNull();
    expect(failsOn(partial, ['a', 'b'])).toBe(false);

    const full = buildReport(results(['a']), labelsOf(['a', 'b']));

    expect(full.full).toBe(true);
    expect(failsOn(full, ['a', 'b'])).toBe(true);
  });

  test('a failed blocked screen fails in a partial run too', () => {
    const report = buildReport(
      results(['a'], (screen, variant) => (variant === 'phone-dark' ? { status: 'failed' } : {})),
    );

    expect(failsOn(report, ['a'])).toBe(true);
  });
});

test.describe('names in the list', () => {
  test('a name that is no screen is reported', () => {
    expect(unknownBlocking(['a', 'typo'], ['a [desktop-light]', 'b (phone)'])).toEqual(['typo']);
    expect(unknownBlocking('all', [])).toEqual([]);

    const report = fullRun(['a']);

    expect(blockingErrors(report, ['a', 'typo']).unknown).toEqual(['typo']);
    expect(failsOn(report, ['a', 'typo'])).toBe(true);
  });

  test('the base name drops the variant or project of every screen name', () => {
    for (const screen of buildScreens()) {
      for (const variant of VARIANTS) {
        expect(baseName(screenLabel({ screen: screen.name, variant }))).toBe(screen.name);
      }

      expect(baseName(`${screen.name} (phone)`)).toBe(screen.name);
      expect(baseName(screen.name)).toBe(screen.name);
    }

    expect(baseName('odd (name) [phone-dark]')).toBe('odd (name)');
    expect(baseName('odd [name] (phone)')).toBe('odd [name]');
  });

  test('a skipped and a failed entry of one screen give the same name', () => {
    const report = buildReport(
      [
        { screen: 'a [phone-dark]', project: 'phone', status: 'failed', findings: [] },
        { screen: 'a', project: 'desktop', status: 'skipped', findings: [], skipReason: 'x' },
      ],
      [],
    );

    expect(report.screens.map(baseName)).toEqual(['a', 'a']);
  });

  test('the real list names only screens', () => {
    expect(
      unknownBlocking(
        BLOCKING,
        buildScreens().map((screen) => screen.name),
      ),
    ).toEqual([]);
  });

  test('the real list is not empty', () => {
    expect(BLOCKING === 'all' || BLOCKING.length > 0).toBe(true);
  });

  test('the known skips are the expected skips', () => {
    expect([...KNOWN_SKIPS].sort()).toEqual(Object.keys(EXPECTED_SKIPS).sort());
  });
});

test.describe('the report', () => {
  test('carries its screens, the expected names and whether the run was full', () => {
    const full = fullRun(['a']);

    expect(full.full).toBe(true);
    expect(full.expected).toEqual(labelsOf(['a']).sort());
    expect(full.screens).toEqual(labelsOf(['a']).sort());
    expect(JSON.parse(JSON.stringify(full))).toEqual(full);
  });

  test('a rebuilt report from results.json agrees on full', () => {
    const names = ['a', 'b'];
    const saved = JSON.parse(
      JSON.stringify({ expected: labelsOf(names), results: results(names) }),
    ) as { expected: string[] | null; results: ScreenResult[] };

    expect(buildReport(saved.results, saved.expected ?? undefined)).toEqual(fullRun(names));

    const partial = JSON.parse(JSON.stringify({ expected: null, results: results(names) })) as {
      expected: string[] | null;
      results: ScreenResult[];
    };

    expect(buildReport(partial.results, partial.expected ?? undefined).full).toBe(false);
  });

  test('the markdown has a Blocking section only when given a list', () => {
    const report = fullRun(['a'], () => ({ findings: [error()] }));

    expect(toMarkdown(report)).not.toContain('## Blocking');
    expect(toMarkdown(report, ['a'])).toContain(
      '## Blocking\n\nBlocking: 1 clean screens, 1 failing groups',
    );
    expect(toMarkdown(report, [])).toContain('Blocking: 0 clean screens, 0 failing groups');
    expect(toMarkdown(report, [])).toContain('Errors on screens that are not clean yet: 1 groups');
  });
});

// ---- gate.ts -----------------------------------------------------------------------------------

const GATE = join(process.cwd(), 'accessibility', 'gate.ts');
const dir = mkdtempSync(join(tmpdir(), 'a11y-gate-'));
let counter = 0;

function gate(content: string | null, ...args: string[]) {
  const file = join(dir, `report-${(counter += 1)}.json`);

  if (content !== null) {
    writeFileSync(file, content);
  }

  const run = spawnSync(process.execPath, [GATE, file, ...args], { encoding: 'utf8' });

  return { code: run.status, out: `${run.stdout}${run.stderr}` };
}

const json = (value: unknown): string => JSON.stringify(value, null, 2);

// Node 22 before 22.18 cannot run a .ts file; the frontend pins Node 24, which CI uses.
const probe = spawnSync(process.execPath, [GATE, join(dir, 'none.json')], { encoding: 'utf8' });
const canStripTypes = probe.stderr.includes('Accessibility gate:');

test.describe('gate.ts', () => {
  test.skip(
    !canStripTypes,
    `Node ${process.versions.node} cannot run a .ts file (type stripping needs 22.18 or newer; CI runs the frontend's Node 24)`,
  );

  const clean = fullRun(['a', 'b']);
  const broken = fullRun(['a', 'b'], (screen, variant) =>
    screen === 'a' && variant === 'desktop-dark' ? { findings: [error()] } : {},
  );

  test('passes a clean report for a clean screen', () => {
    const run = gate(json(clean), '--blocking=a');

    expect(run.code).toBe(0);
    expect(run.out).toContain('Blocking: 1 clean screens, 0 failing groups');
  });

  test('fails an error on a clean screen, names it and says how to fix it', () => {
    const run = gate(json(broken), '--blocking=a');

    expect(run.code).toBe(1);
    expect(run.out).toContain('Blocking: 1 clean screens, 1 failing groups');
    expect(run.out).toContain('color-contrast #a on a (desktop-dark)');
    expect(run.out).toContain('contrast ratio: 2.56');
    expect(run.out).toContain('How to fix: open the screen, run `task test:a11y`');
  });

  test('passes the same error on a screen that is not clean yet', () => {
    expect(gate(json(broken), '--blocking=b').code).toBe(0);
  });

  test("'all' fails on it", () => {
    expect(gate(json(broken), '--blocking=all').code).toBe(1);
  });

  test('uses blocking.ts when no list is given', () => {
    const run = gate(json(broken));

    expect(run.code === 1).toBe(blockingErrors(broken, BLOCKING).failed);
    expect(run.code).toBe(BLOCKING === 'all' || BLOCKING.includes('a') ? 1 : 0);
    expect(run.out).toContain('Blocking: ');
  });

  test('fails a name in the list that is no screen', () => {
    const run = gate(json(clean), '--blocking=a,typo');

    expect(run.code).toBe(1);
    expect(run.out).toContain('unknown screen name in the blocking list: typo');
  });

  test('agrees with the reporter on a partial and the same full report', () => {
    const partial = buildReport(results(['a']));
    const full = buildReport(results(['a']), labelsOf(['a', 'b']));

    for (const report of [partial, full]) {
      const list = ['a', 'b'];

      expect(gate(json(report), `--blocking=${list.join(',')}`).code === 1).toBe(
        blockingErrors(report, list).failed,
      );
    }

    expect(gate(json(partial), '--blocking=a,b').out).toContain('Partial run');
  });

  test('a report of the real screens passes with a non-empty list', () => {
    const names = buildScreens().map((screen) => screen.name);
    const report = buildReport(
      expectedScreens().map((label): ScreenResult => ({
        screen: label,
        project: label.includes('[phone') ? 'phone' : 'desktop',
        status: 'passed',
        findings: [],
      })),
      expectedScreens(),
    );

    expect(gate(json(report), `--blocking=${names.slice(0, 3).join(',')}`).code).toBe(0);
    expect(gate(json(report), '--blocking=all').code).toBe(0);
  });

  test('a missing file fails with a reason', () => {
    const run = gate(null);

    expect(run.code).toBe(1);
    expect(run.out).toContain('no report at');
  });

  test('an empty file fails', () => {
    const run = gate('   \n');

    expect(run.code).toBe(1);
    expect(run.out).toContain('is empty');
  });

  test('invalid and truncated JSON fail', () => {
    expect(gate('not json').out).toContain('not valid JSON');
    expect(gate('not json').code).toBe(1);

    const text = json(clean);
    const run = gate(text.slice(0, text.length / 2));

    expect(run.code).toBe(1);
    expect(run.out).toContain('not valid JSON');
  });

  for (const field of ['groups', 'skipped', 'missing', 'full', 'screens', 'expected']) {
    test(`a report without "${field}" fails`, () => {
      const copy: Record<string, unknown> = { ...clean };

      delete copy[field];

      const run = gate(json(copy), '--blocking=all');

      expect(run.code).toBe(1);
      expect(run.out).toContain(`"${field}"`);
      expect(run.out).toContain('regenerate the report');
    });
  }

  test('an old-shape report, without full and screens, fails', () => {
    const { full, screens, expected, ...old } = clean;

    void full;
    void screens;
    void expected;

    const run = gate(json(old), '--blocking=all');

    expect(run.code).toBe(1);
    expect(run.out).toContain('regenerate the report');
  });

  test('a non-object report fails', () => {
    expect(gate('[]').code).toBe(1);
    expect(gate('null').code).toBe(1);
  });

  test('a full report without its expected list fails', () => {
    expect(gate(json({ ...clean, expected: null })).code).toBe(1);
  });

  test('the fixtures stay out of the real report', () => {
    mkdirSync(dir, { recursive: true });

    expect(gate(json(clean)).code).toBe(0);
  });
});
