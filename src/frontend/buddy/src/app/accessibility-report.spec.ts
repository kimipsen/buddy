import { describe, expect, it } from 'vitest';

import { BLOCKING } from '../../accessibility/blocking';
import { OVERLAYS, OverlayStep } from '../../accessibility/overlays';
import {
  AxeResults,
  Finding,
  ScreenResult,
  baseName,
  blockingErrors,
  buildReport,
  classify,
  DETAIL_MAX_LENGTH,
  collapseVariants,
  detailOf,
  findingsFromAxe,
  toCsv,
  toMarkdown,
  toScreenResult,
  unknownBlocking,
} from '../../accessibility/report';
import { EXPECTED_SKIPS, KEYCLOAK_SCREENS, buildScreens } from '../../accessibility/screens';
import { SCREENSHOT_PAGES } from '../../screenshots/pages';

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    classification: 'error',
    rule: 'color-contrast',
    impact: 'serious',
    target: '#a',
    help: 'Contrast',
    helpUrl: 'https://rules.test/contrast',
    detail: '',
    ...overrides,
  };
}

function result(overrides: Partial<ScreenResult> = {}): ScreenResult {
  return { screen: 'login', project: 'desktop', status: 'passed', findings: [], ...overrides };
}

const AXE: AxeResults = {
  testEngine: { version: '4.10.2' },
  violations: [
    {
      id: 'color-contrast',
      impact: 'serious',
      help: 'Contrast',
      helpUrl: 'https://rules.test/contrast',
      tags: ['cat.color', 'wcag2aa', 'wcag143'],
      nodes: [{ target: ['#a'] }, { target: [['iframe', '#b']] }],
    },
    {
      id: 'region',
      impact: 'moderate',
      tags: ['cat.keyboard', 'best-practice'],
      nodes: [{ target: ['html'] }],
    },
  ],
  incomplete: [{ id: 'aria-valid', impact: null, tags: ['wcag2a'], nodes: [{ target: ['#c'] }] }],
  passes: [{ id: 'label', tags: ['wcag2a'], nodes: [{ target: ['#d'] }] }],
  inapplicable: [{ id: 'video-caption', tags: ['wcag2a'], nodes: [] }],
};

describe('accessibility report: classification', () => {
  it('makes a violation with a WCAG tag an error', () => {
    expect(classify('violation', ['cat.color', 'wcag22aa'])).toBe('error');
    expect(classify('violation', ['wcag143'])).toBe('error');
  });

  it('leaves a best-practice only or untagged violation to judge', () => {
    expect(classify('violation', ['best-practice'])).toBe('to-judge');
    expect(classify('violation', ['cat.aria', 'wcagish'])).toBe('to-judge');
    expect(classify('violation')).toBe('to-judge');
  });

  it('leaves every incomplete result to judge, even with a WCAG tag', () => {
    expect(classify('incomplete', ['wcag2a'])).toBe('to-judge');
  });

  it('drops passes and inapplicable and keeps one finding per element', () => {
    expect(findingsFromAxe(AXE)).toEqual([
      finding({ target: '#a' }),
      finding({ target: 'iframe #b' }),
      finding({
        classification: 'to-judge',
        rule: 'region',
        impact: 'moderate',
        target: 'html',
        help: '',
        helpUrl: '',
      }),
      finding({
        classification: 'to-judge',
        rule: 'aria-valid',
        impact: null,
        target: '#c',
        help: '',
        helpUrl: '',
      }),
    ]);
  });

  it('takes the detail from the check messages of the node', () => {
    const [one] = findingsFromAxe({
      violations: [
        {
          id: 'color-contrast',
          tags: ['wcag2aa'],
          nodes: [
            {
              target: ['#a'],
              any: [{ message: 'Element has insufficient color contrast of 3.1:1' }],
              all: [{ message: '  ' }, { message: 'second' }],
              none: [{}],
            },
          ],
        },
      ],
    });

    expect(one?.detail).toBe('Element has insufficient color contrast of 3.1:1; second');
  });

  it('falls back to the failure summary without its header, and tolerates no detail at all', () => {
    expect(
      detailOf({
        target: ['#a'],
        failureSummary:
          'Fix any of the following:\n  Form element does not have an implicit label\n  Label mismatch\n',
      }),
    ).toBe('Form element does not have an implicit label; Label mismatch');
    expect(detailOf({ target: ['#a'] })).toBe('');
    expect(detailOf({ target: ['#a'], any: [], failureSummary: 'Fix all of the following:' })).toBe(
      '',
    );
  });

  it('puts the detail on one line and cuts it at the limit', () => {
    const long = `line one\nline two ${'x'.repeat(400)}`;
    const detail = detailOf({ target: ['#a'], any: [{ message: long }] });

    expect(detail).not.toContain('\n');
    expect(detail.startsWith('line one line two xxx')).toBe(true);
    expect(detail).toHaveLength(DETAIL_MAX_LENGTH);
    expect(detail.endsWith('…')).toBe(true);
    expect(
      detailOf({ target: ['#a'], any: [{ message: 'y'.repeat(DETAIL_MAX_LENGTH) }] }),
    ).toHaveLength(DETAIL_MAX_LENGTH);
  });

  it('joins a shadow or iframe target with >>', () => {
    const [one] = findingsFromAxe({
      violations: [
        { id: 'x', tags: ['wcag2a'], nodes: [{ target: ['#frame', ['my-el', '#inner']] }] },
      ],
    });

    expect(one?.target).toBe('#frame >> my-el #inner');
  });

  it('treats an unknown impact as none', () => {
    const [one] = findingsFromAxe({
      violations: [{ id: 'x', impact: 'weird', nodes: [{ target: ['a'] }] }],
    });

    expect(one?.impact).toBeNull();
  });
});

describe('accessibility report: toScreenResult', () => {
  const base = { project: 'phone', status: 'passed' as const };

  it('reads the screen annotation, falling back to the title then unknown', () => {
    const annotations = [{ type: 'a11y-screen', description: 'guardian-help' }];

    expect(toScreenResult({ ...base, title: 't', annotations }).screen).toBe('guardian-help');
    expect(toScreenResult({ ...base, title: 't' }).screen).toBe('t');
    expect(toScreenResult({ ...base }).screen).toBe('unknown');
  });

  it('reads the findings attachment from a string or byte body', () => {
    const json = JSON.stringify(AXE);
    const fromString = toScreenResult({
      ...base,
      attachments: [{ name: 'a11y-findings', body: json }],
    });
    const fromBytes = toScreenResult({
      ...base,
      attachments: [{ name: 'a11y-findings', body: new TextEncoder().encode(json) }],
    });

    expect(fromString.findings).toHaveLength(4);
    expect(fromBytes).toEqual(fromString);
    expect(fromString.axeVersion).toBe('4.10.2');
    expect(fromString.project).toBe('phone');
  });

  it('reads the findings attachment from a path through readFile', () => {
    const paths: string[] = [];
    const read = (path: string): string => {
      paths.push(path);
      return JSON.stringify(AXE);
    };
    const out = toScreenResult(
      { ...base, attachments: [{ name: 'a11y-findings', path: '/x.json' }] },
      read,
    );

    expect(paths).toEqual(['/x.json']);
    expect(out.findings).toHaveLength(4);
  });

  it('ignores other attachments and an attachment it cannot read', () => {
    expect(
      toScreenResult({ ...base, attachments: [{ name: 'screenshot', body: 'x' }] }).findings,
    ).toEqual([]);
    expect(
      toScreenResult({ ...base, attachments: [{ name: 'a11y-findings', path: '/x' }] }).findings,
    ).toEqual([]);
  });

  it('takes the skip reason from the skip annotation', () => {
    const out = toScreenResult({
      ...base,
      status: 'skipped',
      annotations: [{ type: 'skip', description: 'No link' }],
    });

    expect(out.skipReason).toBe('No link');
    expect(toScreenResult({ ...base, status: 'skipped' }).skipReason).toBe('No reason given');
    expect(toScreenResult({ ...base }).skipReason).toBeUndefined();
  });

  it('takes the first non-empty error line, without colour codes, for failed and timed out', () => {
    const errors = [{ message: '\n  \u001b[31mError: boom\u001b[39m\nsecond' }];

    expect(toScreenResult({ ...base, status: 'failed', errors }).failure).toBe('Error: boom');
    expect(toScreenResult({ ...base, status: 'timedOut', errors }).failure).toBe('Error: boom');
    expect(toScreenResult({ ...base, status: 'failed' }).failure).toBe('No error message');
    expect(toScreenResult({ ...base }).failure).toBeUndefined();
  });
});

describe('accessibility report: buildReport', () => {
  it('groups by classification, rule and target and lists every screen', () => {
    const report = buildReport([
      result({ screen: 'b', project: 'phone', findings: [finding(), finding({ target: '#z' })] }),
      result({ screen: 'a', findings: [finding({ impact: 'critical' })] }),
      result({ screen: 'c', findings: [finding({ classification: 'to-judge' })] }),
    ]);

    expect(report.groups.map((g) => [g.classification, g.rule, g.target, g.screens])).toEqual([
      ['error', 'color-contrast', '#a', ['a (desktop)', 'b (phone)']],
      ['error', 'color-contrast', '#z', ['b (phone)']],
      ['to-judge', 'color-contrast', '#a', ['c (desktop)']],
    ]);
    expect(report.groups[0]?.impact).toBe('critical');
    expect(report.screensChecked).toBe(3);
  });

  it('collects at most three distinct details per group, first seen first', () => {
    const report = buildReport([
      result({
        findings: [
          finding({ detail: 'd1' }),
          finding({ detail: 'd1' }),
          finding({ detail: '' }),
          finding({ detail: 'd2' }),
        ],
      }),
      result({ screen: 'b', findings: [finding({ detail: 'd3' }), finding({ detail: 'd4' })] }),
    ]);

    expect(report.groups).toHaveLength(1);
    expect(report.groups[0]?.details).toEqual(['d1', 'd2', 'd3']);
    expect(report.groups[0]?.screens).toEqual(['b (desktop)', 'login (desktop)']);
  });

  it('gives a group without any detail an empty list', () => {
    expect(buildReport([result({ findings: [finding()] })]).groups[0]?.details).toEqual([]);
  });

  it('keeps the worst impact whichever screen comes first', () => {
    const worse = buildReport([
      result({ findings: [finding({ impact: 'minor' })] }),
      result({ screen: 'b', findings: [finding({ impact: 'serious' })] }),
    ]);
    const null_ = buildReport([
      result({ findings: [finding({ impact: null })] }),
      result({ screen: 'b', findings: [finding({ impact: 'minor' })] }),
    ]);

    expect(worse.groups[0]?.impact).toBe('serious');
    expect(null_.groups[0]?.impact).toBe('minor');
  });

  it('is independent of the order of the results', () => {
    const results = [
      result({ screen: 'z', findings: [finding({ rule: 'r2' }), finding({ rule: 'r1' })] }),
      result({ screen: 'a', project: 'phone', findings: [finding({ rule: 'r1' })] }),
      result({ screen: 'a', findings: [finding({ rule: 'r1' })] }),
    ];

    expect(buildReport([...results].reverse())).toEqual(buildReport(results));
    expect(buildReport(results).groups[0]?.screens).toEqual([
      'a (desktop)',
      'a (phone)',
      'z (desktop)',
    ]);
  });

  it('lists skipped and failed screens apart from the findings, sorted', () => {
    const report = buildReport([
      result({ screen: 'b', status: 'skipped', skipReason: 'why' }),
      result({ screen: 'a', project: 'phone', status: 'failed', failure: 'boom' }),
      result({ screen: 'a', status: 'timedOut', failure: 'slow' }),
      result({ screen: 'a', status: 'skipped' }),
      result({ screen: 'ok' }),
    ]);

    expect(report.skipped).toEqual([
      { screen: 'a', project: 'desktop', reason: 'No reason given' },
      { screen: 'b', project: 'desktop', reason: 'why' },
    ]);
    expect(report.failed).toEqual([
      { screen: 'a', project: 'desktop', status: 'timedOut', error: 'slow' },
      { screen: 'a', project: 'phone', status: 'failed', error: 'boom' },
    ]);
    expect(report.screensChecked).toBe(1);
  });

  it('shows a failed result with no attachment, and keeps findings it did attach', () => {
    const report = buildReport([
      result({ screen: 'x', status: 'failed' }),
      result({ screen: 'y', status: 'failed', failure: 'late', findings: [finding()] }),
    ]);

    expect(report.failed.map((f) => [f.screen, f.error])).toEqual([
      ['x', 'No error message'],
      ['y', 'late'],
    ]);
    expect(report.groups).toHaveLength(1);
  });

  it('ignores findings of a skipped screen', () => {
    expect(buildReport([result({ status: 'skipped', findings: [finding()] })]).groups).toEqual([]);
  });

  it('reports expected screens that have no result as missing', () => {
    const results = [result({ screen: 'a' }), result({ screen: 'b', status: 'skipped' })];

    expect(buildReport(results, ['z', 'a', 'b', 'm']).missing).toEqual(['m', 'z']);
    expect(buildReport(results).missing).toEqual([]);
  });

  it('puts the axe version in the report, or unknown', () => {
    expect(
      buildReport([result({ axeVersion: '4.10.2' }), result({ axeVersion: '4.10.2' })]).axeVersion,
    ).toBe('4.10.2');
    expect(
      buildReport([result({ axeVersion: '4.11.0' }), result({ axeVersion: '4.10.2' })]).axeVersion,
    ).toBe('4.10.2, 4.11.0');
    expect(buildReport([result()]).axeVersion).toBe('unknown');
  });
});

describe('accessibility report: output', () => {
  const report = buildReport(
    [
      result({
        axeVersion: '4.10.2',
        findings: [
          finding({ target: 'a[title="x|y"]', help: 'Say "hi", ok' }),
          finding({
            classification: 'to-judge',
            rule: 'region',
            impact: null,
            target: 'html',
            help: '',
            helpUrl: '',
          }),
        ],
      }),
      result({ screen: 'skipme', project: 'phone', status: 'skipped', skipReason: 'no link' }),
      result({ screen: 'broken', status: 'failed', failure: 'Error: a | b' }),
    ],
    ['login', 'gone'],
  );

  it('renders the markdown for a fixed input', () => {
    expect(toMarkdown(report)).toBe(
      [
        '# Accessibility report',
        '',
        'axe-core 4.10.2 · 1 screens checked · 1 errors · 1 to judge',
        '',
        '## Errors',
        '',
        '| Rule | Impact | Target | Screens |',
        '| --- | --- | --- | --- |',
        '| [color-contrast](https://rules.test/contrast): Say "hi", ok | serious | `a[title="x\\7c y"]` | login (desktop) |',
        '',
        '## To judge',
        '',
        '| Rule | Impact | Target | Screens |',
        '| --- | --- | --- | --- |',
        '| region |  | `html` | login (desktop) |',
        '',
        '## Failed',
        '',
        '- broken (desktop) (failed): Error: a \\| b',
        '',
        '## Skipped',
        '',
        '- skipme (phone): no link',
        '',
        '## Missing',
        '',
        '- gone',
        '',
      ].join('\n'),
    );
  });

  it('adds a detail line after the table and a last csv column for a group with details', () => {
    const withDetail = buildReport([
      result({
        findings: [
          finding({ detail: 'contrast of 3.1:1 | low' }),
          finding({ target: '#b', detail: 'second, one' }),
        ],
      }),
    ]);

    expect(toMarkdown(withDetail)).toContain(
      [
        '| --- | --- | --- | --- |',
        '| [color-contrast](https://rules.test/contrast): Contrast | serious | `#a` | login (desktop) |',
        '| [color-contrast](https://rules.test/contrast): Contrast | serious | `#b` | login (desktop) |',
        '',
        '- `#a` (color-contrast): contrast of 3.1:1 \\| low',
        '- `#b` (color-contrast): second, one',
        '',
        '## To judge',
      ].join('\n'),
    );
    expect(toCsv(withDetail).split('\n').slice(1, 3)).toEqual([
      'error,color-contrast,serious,#a,login (desktop),Contrast,https://rules.test/contrast,"contrast of 3.1:1 | low"',
      'error,color-contrast,serious,#b,login (desktop),Contrast,https://rules.test/contrast,"second, one"',
    ]);
  });

  it('keeps the backslashes of a selector and escapes those of an error', () => {
    const markdown = toMarkdown(
      buildReport([
        result({ findings: [finding({ target: '.dark\\:p-1 > *' })] }),
        result({ screen: 'x', status: 'failed', failure: 'C:\\a|b' }),
      ]),
    );

    expect(markdown).toContain('| `.dark\\:p-1 > *` |');
    expect(markdown).toContain('C:\\\\a\\|b');
  });

  it('names a screen once when a finding is in all its variants', () => {
    const all = ['desktop-dark', 'desktop-light', 'phone-dark', 'phone-light'];

    expect(
      collapseVariants([...all.map((v) => `login [${v}]`), 'help [phone-dark]', 'x (phone)']),
    ).toEqual(['x (phone)', 'login', 'help (phone-dark)']);
  });

  it('does not repeat the project of a screen that names its variant', () => {
    const report = buildReport([
      result({ screen: 'login [phone-dark]', project: 'phone', findings: [finding()] }),
    ]);

    expect(report.groups[0]?.screens).toEqual(['login [phone-dark]']);
  });

  it('renders "None." for empty sections', () => {
    expect(toMarkdown(buildReport([]))).toBe(
      [
        '# Accessibility report',
        '',
        'axe-core unknown · 0 screens checked · 0 errors · 0 to judge',
        '',
        '## Errors',
        '',
        'None.',
        '',
        '## To judge',
        '',
        'None.',
        '',
        '## Failed',
        '',
        'None.',
        '',
        '## Skipped',
        '',
        'None.',
        '',
        '## Missing',
        '',
        'None.',
        '',
      ].join('\n'),
    );
  });

  it('renders the csv for a fixed input, escaping quotes and separators', () => {
    expect(toCsv(report)).toBe(
      [
        'classification,rule,impact,target,screens,help,help_url,details',
        'error,color-contrast,serious,"a[title=""x|y""]",login (desktop),"Say ""hi"", ok",https://rules.test/contrast,',
        'to-judge,region,,html,login (desktop),,,',
        '',
      ].join('\n'),
    );
  });
});

describe('accessibility screens', () => {
  it('has every documentation page once, in order, before the overlays and Keycloak screens', () => {
    const screens = buildScreens();
    const pages = screens.filter((screen) => screen.kind === 'page');

    expect(pages.map((screen) => screen.name)).toEqual(SCREENSHOT_PAGES.map((page) => page.name));
    expect(screens.slice(0, pages.length)).toEqual(pages);
    expect(screens.map((screen) => screen.kind).slice(pages.length)).toEqual([
      ...OVERLAYS.map(() => 'overlay'),
      ...KEYCLOAK_SCREENS.map(() => 'keycloak'),
    ]);
  });

  it('has unique screen names', () => {
    const names = buildScreens().map((screen) => screen.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it('opens every overlay on an existing page, as that page’s user', () => {
    const screens = buildScreens();

    for (const overlay of OVERLAYS) {
      const page = SCREENSHOT_PAGES.find((candidate) => candidate.name === overlay.page);
      const screen = screens.find((candidate) => candidate.name === overlay.name);

      expect(page, overlay.name).toBeDefined();
      expect(screen?.as).toBe(page?.as);
      expect(screen?.page).toBe(page);
    }
  });

  it('has three Keycloak screens, anonymous', () => {
    const keycloak = buildScreens().filter((screen) => screen.kind === 'keycloak');

    expect(keycloak.map((screen) => [screen.name, screen.keycloak, screen.as])).toEqual([
      ['keycloak-login', 'login', 'anonymous'],
      ['keycloak-register', 'register', 'anonymous'],
      ['keycloak-reset-password', 'reset-password', 'anonymous'],
    ]);
  });

  it('has a fixed expected-skip list for the Keycloak links the realm does not show', () => {
    expect(Object.keys(EXPECTED_SKIPS).sort()).toEqual([
      'keycloak-register',
      'keycloak-reset-password',
    ]);

    for (const reason of Object.values(EXPECTED_SKIPS)) {
      expect(reason.length).toBeGreaterThan(0);
    }
  });

  it('only expects screens that exist to be skipped', () => {
    const names = new Set(buildScreens().map((screen) => screen.name));

    for (const key of Object.keys(EXPECTED_SKIPS)) {
      expect(names.has(key), key).toBe(true);
    }
  });
});

describe('accessibility overlays', () => {
  const DESTRUCTIVE = /confirm|delete|save|submit|remove/i;

  it('has unique names', () => {
    const names = OVERLAYS.map((overlay) => overlay.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it('covers the initial set of menus and dialogs', () => {
    expect(OVERLAYS.map((overlay) => overlay.covers)).toEqual([
      'app-nav-menu',
      'app-profile-menu',
      'app-child-menu',
      'app-icon-picker',
      'app-rule-editor',
      'app-night-edit-dialog',
      'app-task-picker',
      'app-meal-picker',
      'app-delete-account',
    ]);
  });

  it('looks for what opens inside the component it covers', () => {
    for (const overlay of OVERLAYS) {
      expect(overlay.panel.startsWith(`${overlay.covers} `), overlay.name).toBe(true);
    }
  });

  it('gives every viewport steps or a skip reason', () => {
    for (const overlay of OVERLAYS) {
      for (const viewport of ['desktop', 'phone'] as const) {
        const entry = overlay.steps[viewport];
        const steps: readonly OverlayStep[] = 'skip' in entry ? [] : entry;

        if ('skip' in entry) {
          expect(entry.skip.length, `${overlay.name} ${viewport}`).toBeGreaterThan(0);
        } else {
          expect(steps.length, `${overlay.name} ${viewport}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('never clicks a confirm, save, delete, submit or remove step without a reason', () => {
    for (const overlay of OVERLAYS) {
      for (const entry of Object.values(overlay.steps)) {
        if ('skip' in entry) {
          continue;
        }

        for (const step of entry) {
          if (DESTRUCTIVE.test(step.name) || DESTRUCTIVE.test(step.target)) {
            expect(
              step.allowDestructiveName?.length ?? 0,
              `${overlay.name}: ${step.name}`,
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('only gives a reason where a step reads as destructive', () => {
    for (const overlay of OVERLAYS) {
      for (const entry of Object.values(overlay.steps)) {
        if ('skip' in entry) {
          continue;
        }

        for (const step of entry) {
          if (step.allowDestructiveName !== undefined) {
            expect(DESTRUCTIVE.test(step.name) || DESTRUCTIVE.test(step.target), step.name).toBe(
              true,
            );
          }
        }
      }
    }
  });
});

describe('accessibility report: blocking', () => {
  const screens = ['a [desktop-light]', 'a [desktop-dark]', 'b [desktop-light]'];
  const run = (...findings: Finding[]) =>
    buildReport(
      screens.map((screen) =>
        result({ screen, findings: screen === 'a [desktop-dark]' ? findings : [] }),
      ),
      screens,
    );

  it('carries the screen names, the expected names and the full flag', () => {
    const report = run();

    expect(report.screens).toEqual([...screens].sort());
    expect(report.expected).toEqual([...screens].sort());
    expect(report.full).toBe(true);
    expect(buildReport([result()]).full).toBe(false);
    expect(buildReport([result()]).expected).toBeNull();
  });

  it('fails an error on a blocked screen only', () => {
    expect(blockingErrors(run(finding()), ['a']).failed).toBe(true);
    expect(blockingErrors(run(finding()), ['b']).failed).toBe(false);
    expect(blockingErrors(run(finding()), 'all').failed).toBe(true);
    expect(blockingErrors(run(finding({ classification: 'to-judge' })), 'all').failed).toBe(false);
  });

  it('names the screens after the last suffix only', () => {
    expect(baseName('login [phone-dark]')).toBe('login');
    expect(baseName('login (phone)')).toBe('login');
    expect(baseName('odd (name) [phone-dark]')).toBe('odd (name)');
    expect(baseName('login')).toBe('login');
  });

  it('reports names that are no screen', () => {
    expect(unknownBlocking(['a', 'typo'], screens)).toEqual(['typo']);
  });

  it('is not empty, fails on an error on a listed screen, and names only real screens', () => {
    expect(BLOCKING === 'all' || BLOCKING.length > 0).toBe(true);
    expect(blockingErrors(run(), BLOCKING).failed).toBe(false);
    expect(blockingErrors(run(finding()), BLOCKING).failed).toBe(
      BLOCKING === 'all' || BLOCKING.includes('a'),
    );
    expect(
      unknownBlocking(
        BLOCKING,
        buildScreens().map((screen) => screen.name),
      ),
    ).toEqual([]);
  });
});
