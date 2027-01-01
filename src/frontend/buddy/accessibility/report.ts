// Pure report logic of the automatic accessibility check (issue #379): turns what the Playwright
// check (and its reporter) collected per screen into one grouped, deterministic report.
//
// No imports on purpose, and no clock: src/app/accessibility-report.spec.ts imports this file, and
// it must not pull in Node or Playwright code. Reading an attachment from disk goes through the
// `readFile` callback the caller passes in.

export type Classification = 'error' | 'to-judge';

export type Impact = 'minor' | 'moderate' | 'serious' | 'critical';

export type ScreenStatus = 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';

// The parts of an axe-core rule result this module reads.
// One check of a node; `message` says what was measured (a contrast ratio, a label mismatch).
export interface AxeCheck {
  message?: string;
}

export interface AxeNode {
  // Selector per element; an element in an iframe or shadow root is a list of selectors.
  target: readonly (string | readonly string[])[];
  any?: readonly AxeCheck[];
  all?: readonly AxeCheck[];
  none?: readonly AxeCheck[];
  // axe's own summary of the checks, e.g. "Fix any of the following:\n  Element has ...".
  failureSummary?: string;
}

export interface AxeRule {
  id: string;
  impact?: string | null;
  help?: string;
  helpUrl?: string;
  tags?: readonly string[];
  nodes?: readonly AxeNode[];
}

// What the check attaches to a screen's result: axe's own output. `passes` and `inapplicable` may
// be present in it and are dropped here.
export interface AxeResults {
  testEngine?: { version?: string };
  violations?: readonly AxeRule[];
  incomplete?: readonly AxeRule[];
  passes?: readonly AxeRule[];
  inapplicable?: readonly AxeRule[];
}

// One element failing (or needing a human look at) one rule on one screen.
export interface Finding {
  classification: Classification;
  rule: string;
  impact: Impact | null;
  target: string;
  help: string;
  // axe's page explaining the rule.
  helpUrl: string;
  // What axe measured for this element (the contrast ratio, the name that does not match), on one
  // line of at most DETAIL_MAX_LENGTH characters; empty when axe gave nothing.
  detail: string;
}

export interface ScreenResult {
  // The screen's name (page, overlay or Keycloak screen) from the `a11y-screen` annotation.
  screen: string;
  // The Playwright project (`desktop`, `phone`).
  project: string;
  status: ScreenStatus;
  findings: readonly Finding[];
  axeVersion?: string;
  // Why the screen was skipped, from its skip annotation.
  skipReason?: string;
  // First error line of a failed or timed out screen.
  failure?: string;
}

export interface GroupedFinding {
  classification: Classification;
  rule: string;
  impact: Impact | null;
  target: string;
  help: string;
  helpUrl: string;
  // The distinct details of the elements in the group, first seen first, at most MAX_DETAILS.
  details: readonly string[];
  // `screen [variant]`, or `screen (project)` for a screen without a variant; sorted.
  screens: readonly string[];
}

export interface SkippedScreen {
  screen: string;
  project: string;
  reason: string;
}

export interface FailedScreen {
  screen: string;
  project: string;
  status: 'failed' | 'timedOut' | 'interrupted';
  error: string;
}

export interface Report {
  axeVersion: string;
  screensChecked: number;
  groups: readonly GroupedFinding[];
  skipped: readonly SkippedScreen[];
  failed: readonly FailedScreen[];
  // Expected screens no result exists for, sorted.
  missing: readonly string[];
  // Every screen name (`screen [variant]`) that produced a result, failed and skipped ones
  // included, sorted. A clean screen is in no group, so this is how the gate knows it was checked.
  screens: readonly string[];
  // The screen names a full run reports (sorted), or null on a partial run.
  expected: readonly string[] | null;
  // True for a full run (`expected` is set): only then are absent and missing screens judged.
  full: boolean;
}

// The screens the check fails on: all of them, or the names (without variant) of the clean ones.
export type Blocking = 'all' | readonly string[];

// ---- Classification ----------------------------------------------------------------------------

const IMPACT_ORDER: readonly Impact[] = ['minor', 'moderate', 'serious', 'critical'];

function toImpact(value: string | null | undefined): Impact | null {
  return IMPACT_ORDER.find((impact) => impact === value) ?? null;
}

// No impact ranks below `minor`.
function impactRank(impact: Impact | null): number {
  return impact === null ? -1 : IMPACT_ORDER.indexOf(impact);
}

// A violation of a WCAG success criterion (any `wcag...` tag) is an error. A violation that only
// carries `best-practice` (or no WCAG tag) and every `incomplete` result is left to a human.
export function classify(
  kind: 'violation' | 'incomplete',
  tags: readonly string[] = [],
): Classification {
  if (kind === 'incomplete') {
    return 'to-judge';
  }

  return tags.some((tag) => /^wcag\d/.test(tag)) ? 'error' : 'to-judge';
}

export const DETAIL_MAX_LENGTH = 240;
export const MAX_DETAILS = 3;

const SUMMARY_HEADER = /^fix (any|all) of the following:$/i;

function oneLine(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();

  return line.length > DETAIL_MAX_LENGTH
    ? `${line.slice(0, DETAIL_MAX_LENGTH - 1).trimEnd()}…`
    : line;
}

// The messages of the node's checks, or else the lines of axe's failure summary; one line.
export function detailOf(node: AxeNode): string {
  const messages = [...(node.any ?? []), ...(node.all ?? []), ...(node.none ?? [])]
    .map((check) => check.message?.trim() ?? '')
    .filter((message) => message.length > 0);

  if (messages.length > 0) {
    return oneLine(messages.join('; '));
  }

  const lines = (node.failureSummary ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !SUMMARY_HEADER.test(line));

  return oneLine(lines.join('; '));
}

export function targetToString(target: AxeNode['target']): string {
  return target.map((part) => (typeof part === 'string' ? part : part.join(' '))).join(' >> ');
}

// `passes` and `inapplicable` are dropped. One finding per element and rule, in axe's order.
export function findingsFromAxe(results: AxeResults): Finding[] {
  const findings: Finding[] = [];
  const add = (kind: 'violation' | 'incomplete', rules: readonly AxeRule[] | undefined): void => {
    for (const rule of rules ?? []) {
      const classification = classify(kind, rule.tags);

      for (const node of rule.nodes ?? []) {
        findings.push({
          classification,
          rule: rule.id,
          impact: toImpact(rule.impact),
          target: targetToString(node.target),
          help: rule.help ?? '',
          helpUrl: rule.helpUrl ?? '',
          detail: detailOf(node),
        });
      }
    }
  };

  add('violation', results.violations);
  add('incomplete', results.incomplete);

  return findings;
}

// ---- One screen's result -----------------------------------------------------------------------

export const SCREEN_ANNOTATION = 'a11y-screen';
export const FINDINGS_ATTACHMENT = 'a11y-findings';

export interface ResultAnnotation {
  type: string;
  description?: string;
}

export interface ResultAttachment {
  name: string;
  contentType?: string;
  body?: Uint8Array | string;
  path?: string;
}

export interface ResultInput {
  // Fallback when there is no `a11y-screen` annotation (the test title).
  title?: string;
  project: string;
  status: ScreenStatus;
  annotations?: readonly ResultAnnotation[];
  attachments?: readonly ResultAttachment[];
  errors?: readonly { message?: string }[];
}

// Reads a file's text; given by the caller because this module imports nothing.
export type ReadFile = (path: string) => string;

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

function firstLine(message: string | undefined): string {
  const line = (message ?? '')
    .replace(ANSI, '')
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part.length > 0);

  return line ?? 'No error message';
}

function attachmentText(
  attachment: ResultAttachment,
  readFile: ReadFile | undefined,
): string | null {
  if (attachment.body !== undefined) {
    return typeof attachment.body === 'string'
      ? attachment.body
      : new TextDecoder().decode(attachment.body);
  }

  if (attachment.path !== undefined && readFile) {
    return readFile(attachment.path);
  }

  return null;
}

export function toScreenResult(input: ResultInput, readFile?: ReadFile): ScreenResult {
  const annotations = input.annotations ?? [];
  const screen =
    annotations.find((annotation) => annotation.type === SCREEN_ANNOTATION)?.description ??
    input.title ??
    'unknown';

  const result: { -readonly [K in keyof ScreenResult]: ScreenResult[K] } = {
    screen,
    project: input.project,
    status: input.status,
    findings: [],
  };

  const attachment = (input.attachments ?? []).find((item) => item.name === FINDINGS_ATTACHMENT);
  const text = attachment ? attachmentText(attachment, readFile) : null;

  if (text) {
    const axe = JSON.parse(text) as AxeResults;

    result.findings = findingsFromAxe(axe);

    if (axe.testEngine?.version) {
      result.axeVersion = axe.testEngine.version;
    }
  }

  if (input.status === 'skipped') {
    const reason = annotations.find((annotation) => annotation.type === 'skip')?.description;

    result.skipReason = reason && reason.length > 0 ? reason : 'No reason given';
  }

  if (input.status === 'failed' || input.status === 'timedOut' || input.status === 'interrupted') {
    result.failure = firstLine(input.errors?.[0]?.message);
  }

  return result;
}

// ---- The report --------------------------------------------------------------------------------

function compare(a: string, b: string): number {
  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
}

function label(screen: string, project: string): string {
  // `login [desktop-light]` already names the project.
  return screen.endsWith(']') ? screen : `${screen} (${project})`;
}

interface Group {
  group: GroupedFinding;
  screens: Set<string>;
  details: Set<string>;
}

function addFindings(groups: Map<string, Group>, result: ScreenResult): void {
  const screen = label(result.screen, result.project);

  for (const finding of result.findings) {
    const key = [finding.classification, finding.rule, finding.target].join('\u0000');
    const entry = groups.get(key);

    if (!entry) {
      const { detail, ...rest } = finding;

      groups.set(key, {
        group: { ...rest, details: [], screens: [] },
        screens: new Set([screen]),
        details: new Set(detail ? [detail] : []),
      });
      continue;
    }

    entry.screens.add(screen);

    if (finding.detail) {
      entry.details.add(finding.detail);
    }

    if (impactRank(finding.impact) > impactRank(entry.group.impact)) {
      entry.group = { ...entry.group, impact: finding.impact };
    }
  }
}

function byScreen(
  a: { screen: string; project: string },
  b: { screen: string; project: string },
): number {
  return compare(a.screen, b.screen) || compare(a.project, b.project);
}

export function buildReport(
  results: readonly ScreenResult[],
  expected?: readonly string[],
): Report {
  const groups = new Map<string, Group>();
  const skipped: SkippedScreen[] = [];
  const failed: FailedScreen[] = [];
  const versions = new Set<string>();
  let screensChecked = 0;

  for (const result of results) {
    if (result.axeVersion) {
      versions.add(result.axeVersion);
    }

    if (result.status === 'skipped') {
      skipped.push({
        screen: result.screen,
        project: result.project,
        reason: result.skipReason ?? 'No reason given',
      });
      continue;
    }

    if (
      result.status === 'failed' ||
      result.status === 'timedOut' ||
      result.status === 'interrupted'
    ) {
      failed.push({
        screen: result.screen,
        project: result.project,
        status: result.status,
        error: result.failure ?? 'No error message',
      });
    } else {
      screensChecked += 1;
    }

    addFindings(groups, result);
  }

  const grouped = [...groups.values()]
    .map(({ group, screens, details }) => ({
      ...group,
      details: [...details].slice(0, MAX_DETAILS),
      screens: [...screens].sort(compare),
    }))
    .sort(
      (a, b) =>
        compare(a.classification, b.classification) ||
        compare(a.rule, b.rule) ||
        compare(a.target, b.target),
    );

  skipped.sort(byScreen);
  failed.sort(byScreen);

  const seen = new Set(results.map((result) => result.screen));
  const reported = new Set(results.map((result) => label(result.screen, result.project)));

  return {
    axeVersion: [...versions].sort(compare).join(', ') || 'unknown',
    screensChecked,
    groups: grouped,
    skipped,
    failed,
    missing: (expected ?? []).filter((screen) => !seen.has(screen)).sort(compare),
    screens: [...reported].sort(compare),
    expected: expected ? [...new Set(expected)].sort(compare) : null,
    full: expected !== undefined,
  };
}

// ---- Blocking ----------------------------------------------------------------------------------

// Screens (by name) that may be skipped without failing a blocked check: the two Keycloak screens
// the login form has no link to (EXPECTED_SKIPS in screens.ts, which a unit spec keeps in step).
export const KNOWN_SKIPS: readonly string[] = ['keycloak-register', 'keycloak-reset-password'];

// `login [desktop-dark]` and `login (phone)` -> `login`; a name without either stays as it is. Only
// the last suffix counts, so a screen name that itself contains " (" or " [" survives.
export function baseName(screenLabel: string): string {
  const open = screenLabel.endsWith(']') ? ' [' : screenLabel.endsWith(')') ? ' (' : null;
  const at = open === null ? -1 : screenLabel.lastIndexOf(open);

  return at > 0 ? screenLabel.slice(0, at) : screenLabel;
}

function isBlocked(blocking: Blocking, screen: string): boolean {
  return blocking === 'all' || blocking.includes(baseName(screen));
}

// The names in the list that no screen goes by: a typo or a renamed screen must not silently stop
// blocking. `screenNames` are screen names with or without variant.
export function unknownBlocking(blocking: Blocking, screenNames: readonly string[]): string[] {
  if (blocking === 'all') {
    return [];
  }

  const known = new Set(screenNames.map(baseName));

  return blocking.filter((name) => !known.has(name));
}

export interface BlockingResult {
  // Error groups with a screen that must stay clean.
  failing: GroupedFinding[];
  // The other error groups: on screens that are not clean yet.
  reported: GroupedFinding[];
  // Blocked screens (with variant) that failed, are missing or were skipped, with why; sorted.
  unchecked: string[];
  // Names in the list that are no screen; only judged on a full run.
  unknown: string[];
  // True when anything above makes the check fail.
  failed: boolean;
}

// The screens of a group that the check blocks on.
export function blockedScreensOf(group: GroupedFinding, blocking: Blocking): string[] {
  return group.screens.filter((screen) => isBlocked(blocking, screen));
}

export function blockingErrors(report: Report, blocking: Blocking): BlockingResult {
  const failing: GroupedFinding[] = [];
  const reported: GroupedFinding[] = [];

  for (const group of report.groups) {
    if (group.classification !== 'error') {
      continue;
    }

    (blockedScreensOf(group, blocking).length > 0 ? failing : reported).push(group);
  }

  const unchecked = new Map<string, string>();

  for (const item of report.failed) {
    const screen = label(item.screen, item.project);

    if (isBlocked(blocking, screen)) {
      unchecked.set(screen, `${item.status}: ${item.error}`);
    }
  }

  // A partial run (one screen, one project) is judged on what it checked.
  if (report.full) {
    for (const item of report.skipped) {
      const screen = label(item.screen, item.project);

      if (isBlocked(blocking, screen) && !KNOWN_SKIPS.includes(baseName(screen))) {
        unchecked.set(screen, `skipped: ${item.reason}`);
      }
    }

    const checked = new Set(report.screens);

    for (const screen of [...report.missing, ...(report.expected ?? [])]) {
      if (isBlocked(blocking, screen) && !checked.has(screen)) {
        unchecked.set(screen, 'missing: no result');
      }
    }
  }

  const unknown = report.full ? unknownBlocking(blocking, report.expected ?? report.screens) : [];
  const uncheckedList = [...unchecked].map(([screen, why]) => `${screen}: ${why}`).sort(compare);

  return {
    failing,
    reported,
    unchecked: uncheckedList,
    unknown,
    failed: failing.length > 0 || uncheckedList.length > 0 || unknown.length > 0,
  };
}

// How many screens are held to zero errors, for the "Blocking:" line.
function blockedCount(report: Report, blocking: Blocking): number {
  return blocking === 'all'
    ? new Set((report.expected ?? report.screens).map(baseName)).size
    : blocking.length;
}

// The lines the gate prints and the report shows; the first is fixed.
export function blockingLines(report: Report, blocking: Blocking): string[] {
  const result = blockingErrors(report, blocking);
  const lines = [
    `Blocking: ${blockedCount(report, blocking)} clean screens, ${result.failing.length} failing groups`,
  ];

  if (!report.full) {
    lines.push('Partial run: screens that are absent, missing or skipped are not judged.');
  }

  for (const group of result.failing) {
    const detail = group.details.length > 0 ? ` (${group.details.join(' / ')})` : '';

    lines.push(
      `- ${group.rule} ${group.target} on ${collapseVariants(blockedScreensOf(group, blocking)).join(', ')}${detail}`,
    );
  }

  for (const item of result.unchecked) {
    lines.push(`- not checked: ${item}`);
  }

  for (const name of result.unknown) {
    lines.push(`- unknown screen name in the blocking list: ${name}`);
  }

  lines.push(`Errors on screens that are not clean yet: ${result.reported.length} groups`);

  return lines;
}

export const HOW_TO_FIX =
  'How to fix: open the screen, run `task test:a11y`, see docs/frontend/accessibility.md#blocking';

// Why a parsed `report.json` cannot be judged, or null when it has the shape the gate needs.
export function reportProblem(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return 'report.json is not an object';
  }

  const report = data as Record<string, unknown>;

  for (const field of ['groups', 'skipped', 'missing', 'screens'] as const) {
    if (!Array.isArray(report[field])) {
      return `report.json has no "${field}" list; regenerate the report with the current check`;
    }
  }

  if (typeof report['full'] !== 'boolean') {
    return 'report.json has no "full" flag; regenerate the report with the current check';
  }

  if (
    !('expected' in report) ||
    (report['expected'] !== null && !Array.isArray(report['expected']))
  ) {
    return 'report.json has no "expected" list; regenerate the report with the current check';
  }

  if (report['full'] && report['expected'] === null) {
    return 'report.json is a full run without an "expected" list';
  }

  const groups = report['groups'] as unknown[];

  if (
    !groups.every(
      (group) =>
        typeof group === 'object' &&
        group !== null &&
        typeof (group as Record<string, unknown>)['classification'] === 'string' &&
        Array.isArray((group as Record<string, unknown>)['screens']),
    )
  ) {
    return 'report.json has a group without "classification" or "screens"';
  }

  return null;
}

// ---- Output ------------------------------------------------------------------------------------

// Plain text in a markdown table or list.
function cell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/[\\|]/g, (character) => `\\${character}`);
}

// A selector as a code span, so markdown leaves its backslashes and asterisks alone. A pipe would
// end the table cell even there, so it becomes its CSS escape, which selects the same element.
function codeCell(selector: string): string {
  const text = selector.replace(/\r?\n/g, ' ').replace(/\\?\|/g, '\\7c ');

  return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
}

function ruleCell(group: GroupedFinding): string {
  const rule = group.helpUrl ? `[${cell(group.rule)}](${group.helpUrl})` : cell(group.rule);

  return group.help ? `${rule}: ${cell(group.help)}` : rule;
}

const VARIANT_COUNT = 4;

// `login [desktop-dark]`, `login [desktop-light]` -> `login (desktop-dark, desktop-light)`, and
// just `login` when the finding is in all four variants.
export function collapseVariants(screens: readonly string[]): string[] {
  const variants = new Map<string, string[]>();
  const collapsed: string[] = [];

  for (const screen of screens) {
    const match = /^([^[]+) \[([^\]]+)\]$/.exec(screen);

    if (match) {
      variants.set(match[1], [...(variants.get(match[1]) ?? []), match[2]]);
    } else {
      collapsed.push(screen);
    }
  }

  for (const [screen, names] of variants) {
    collapsed.push(names.length === VARIANT_COUNT ? screen : `${screen} (${names.join(', ')})`);
  }

  return collapsed;
}

// `blocking` adds the "Blocking" section; left out, the report says nothing about it.
export function toMarkdown(report: Report, blocking?: Blocking): string {
  const errors = report.groups.filter((group) => group.classification === 'error');
  const toJudge = report.groups.filter((group) => group.classification === 'to-judge');
  const lines: string[] = [
    '# Accessibility report',
    '',
    `axe-core ${report.axeVersion} · ${report.screensChecked} screens checked · ${errors.length} errors · ${toJudge.length} to judge`,
    '',
  ];

  if (blocking !== undefined) {
    lines.push('## Blocking', '');

    // Paragraphs are separated by a blank line; the "- " lines stay one list.
    let previous = '';

    for (const line of blockingLines(report, blocking)) {
      if (previous !== '' && !(previous.startsWith('- ') && line.startsWith('- '))) {
        lines.push('');
      }

      lines.push(line);
      previous = line;
    }

    lines.push('');
  }

  const table = (title: string, groups: readonly GroupedFinding[]): void => {
    lines.push(`## ${title}`, '');

    if (groups.length === 0) {
      lines.push('None.', '');
      return;
    }

    const details: string[] = [];

    lines.push('| Rule | Impact | Target | Screens |', '| --- | --- | --- | --- |');

    for (const group of groups) {
      lines.push(
        `| ${ruleCell(group)} | ${group.impact ?? ''} | ${codeCell(group.target)} | ${cell(collapseVariants(group.screens).join(', '))} |`,
      );

      if (group.details.length > 0) {
        details.push(
          `- ${codeCell(group.target)} (${group.rule}): ${cell(group.details.join(' / '))}`,
        );
      }
    }

    lines.push('');

    // A table cell is no place for a sentence, so what axe measured follows the table.
    if (details.length > 0) {
      lines.push(...details, '');
    }
  };

  table('Errors', errors);
  table('To judge', toJudge);

  lines.push('## Failed', '');
  lines.push(
    ...(report.failed.length === 0
      ? ['None.']
      : report.failed.map(
          (item) =>
            `- ${cell(label(item.screen, item.project))} (${item.status}): ${cell(item.error)}`,
        )),
    '',
  );

  lines.push('## Skipped', '');
  lines.push(
    ...(report.skipped.length === 0
      ? ['None.']
      : report.skipped.map(
          (item) => `- ${cell(label(item.screen, item.project))}: ${cell(item.reason)}`,
        )),
    '',
  );

  lines.push('## Missing', '');
  lines.push(
    ...(report.missing.length === 0 ? ['None.'] : report.missing.map((name) => `- ${cell(name)}`)),
    '',
  );

  return lines.join('\n');
}

function csvField(value: string): string {
  return /[",\r\n]/.test(value) || value.includes('|') ? `"${value.replaceAll('"', '""')}"` : value;
}

export function toCsv(report: Report): string {
  const rows = [
    ['classification', 'rule', 'impact', 'target', 'screens', 'help', 'help_url', 'details'],
    ...report.groups.map((group) => [
      group.classification,
      group.rule,
      group.impact ?? '',
      group.target,
      group.screens.join('; '),
      group.help,
      group.helpUrl,
      group.details.join(' / '),
    ]),
  ];

  return rows.map((row) => row.map(csvField).join(',')).join('\n') + '\n';
}
