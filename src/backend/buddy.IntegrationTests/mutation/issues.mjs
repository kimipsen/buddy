#!/usr/bin/env node
// Rolling GitHub issues for the surviving backend mutants (#431).
//
//   node mutation/issues.mjs --results FILE... --out-dir DIR [--out FILE] [--max-chars N]
//   node mutation/issues.mjs --plan-sync issues.json --out-dir DIR [--dry-run] [--max-creates N]
//   (both: [--source-root DIR] [--test-root DIR] [--tools-json FILE]; run from buddy.IntegrationTests)
//
// Build mode merges the shards' `backend-mutation-results.json` files (newest `testedAt` per file),
// compares every entry's fingerprint with the checkout's, and writes one issue body per feature that
// has open survivors (`NNN-<slug>.md`) plus `manifest.json`. `--out` writes the same findings of every
// feature, uncut. Plan mode reads that manifest and bodies and the merged open + closed
// `mutation-testing` issues and prints what to do with them (JSON, or one line per action with
// `--dry-run`); it only plans, the workflow executes. The engine is the frontend's
// `mutation-issue.mjs`; the backend scope (key prefix `backend/`, scope marker) keeps the two
// nightly syncs away from each other's issues.
//
// stale   = a stored entry whose fingerprint differs from the checkout's (its old findings are left out
//           of the list and only named; listed in the manifest only when it had open survivors)
// untested = a mutable file without an entry
// With GITHUB_REPOSITORY and GITHUB_SHA set, findings link to the file at that commit.
// Exit: 0 done, 2 usage or read error, or an empty store (`entries === 0`): nothing is planned then,
// so no issue is closed because every shard died.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_MAX_CHARS, LABEL, buildGroupBody, formatPlan, groupSlug,
  outdatedNote, planSync, renderFinding,
} from '../../../frontend/buddy/scripts/mutation-issue.mjs';
import { compare, featureOf } from './lib/files.mjs';
import { planAll } from './lib/plan.mjs';
import { emptyCounts, openSurvivors, readResults, dropMissing } from './lib/results.mjs';
import { formatScore, mergeStores, sumCounts } from './summary.mjs';

export const DEFAULT_MAX_CREATES = Infinity;
const KEY_PREFIX = 'backend/';
const LINK_PREFIX = 'src/backend/buddy/';
const ROOT_FEATURE = '(root)';

const featureName = (key) => key.slice(KEY_PREFIX.length);

function headerLine(group) {
  const findings = group.sections.reduce((sum, s) => sum + s.items.length, 0);
  return `Feature \`${group.featureName}\` (${group.sections.length} file(s), ${findings} finding(s) in this issue).`;
}

export const BACKEND_SCOPE = {
  name: 'backend',
  titlePrefix: 'Backend mutation testing findings',
  keyPrefix: KEY_PREFIX,
  scopeMarker: '<!-- mutation-scope: backend -->',
  cutNote: "`backend-mutation-findings.md` in the run's `backend-mutation-findings` artifact.",
  headerLine,
};

const titleOf = (feature) =>
  feature === ROOT_FEATURE
    ? `${BACKEND_SCOPE.titlePrefix} (root files)`
    : `${BACKEND_SCOPE.titlePrefix} (${feature})`;

const byLineThenMutator = (a, b) => a.line - b.line || compare(String(a.mutator), String(b.mutator));

const HOW_TO =
  'Each entry is `line: Mutator` followed by the original code and the replacement that no test noticed. ' +
  'Fix a finding by adding or tightening an integration test so it fails for the replacement; ' +
  '[equivalent mutants](https://stryker-mutator.io/docs/mutation-testing-elements/equivalent-mutants/) can be ignored with a `// Stryker disable once <Mutator> : <reason>` comment. ' +
  'There `<Mutator>` is the short name (`String`, `Statement`, `Block`, `Equality`, `Logical`, `Boolean`, `Conditional`, `NullCoalescing`, `Linq`, ...), not the name in the list: ' +
  'Stryker silently ignores a name it does not know. The `mutation-fix-backend` skill prints it for each finding.';

/**
 * Pure core. `store` is the merged results, `files` the checkout's [{ path, fingerprint }].
 * Returns { entries, untested, stale, groups, full } where a group is
 * { key, title, featureName, files, findings, body }.
 */
export function buildBackendIssues(store, files, opts = {}) {
  const { maxChars = DEFAULT_MAX_CHARS, repo, sha, server = 'https://github.com', runId } = opts;
  const current = new Map(files.map((f) => [f.path, f.fingerprint]));
  const live = dropMissing(store, current.keys());
  const paths = Object.keys(live).toSorted(compare);
  const untested = files.map((f) => f.path).filter((p) => !(p in live)).toSorted(compare);
  const staleAll = paths.filter((p) => live[p].fingerprint !== current.get(p));
  const stale = staleAll.filter((p) => openSurvivors(live[p]).length > 0);
  const staleSet = new Set(staleAll);

  const features = new Map();
  const featureFor = (path) => {
    const name = featureOf(path) === '.' ? ROOT_FEATURE : featureOf(path);
    if (!features.has(name)) features.set(name, { name, counts: [], sections: [], outdated: [] });
    return features.get(name);
  };
  for (const path of paths) {
    const entry = live[path];
    const feature = featureFor(path);
    if (staleSet.has(path)) {
      const old = openSurvivors(entry).length;
      if (old > 0) feature.outdated.push({ path, old });
      continue;
    }
    feature.counts.push(entry.counts ?? emptyCounts());
    const links = repo && sha ? { server, repo, sha, prefix: LINK_PREFIX, path } : null;
    const items = openSurvivors(entry)
      .toSorted(byLineThenMutator)
      .map((s) => renderFinding(s, links));
    if (items.length > 0) feature.sections.push({ path, items });
  }

  const runLink = runId && repo ? ` by [this run](${server}/${repo}/actions/runs/${runId})` : '';
  const generated = sha
    ? `Generated from \`${sha.slice(0, 7)}\`${runLink}. ` +
      'This issue is rewritten by every nightly run, so ticked boxes are not kept; a fixed mutant simply disappears.'
    : '';
  const ctxFor = (feature) => ({
    scoreLine: `Mutation score: **${formatScore(sumCounts(feature.counts))}** (this feature's files tested against this commit)`,
    generated,
    howTo: HOW_TO,
    groupCount: 0,
  });

  const groups = [];
  const fullParts = [];
  for (const feature of [...features.values()].toSorted((a, b) => compare(a.name, b.name))) {
    if (feature.sections.length === 0) continue;
    const key = `${KEY_PREFIX}${feature.name}`;
    const def = {
      key,
      featureName: feature.name,
      scope: BACKEND_SCOPE,
      sections: feature.sections,
      outdated: feature.outdated,
    };
    const ctx = ctxFor(feature);
    const title = titleOf(feature.name);
    groups.push({
      key,
      title,
      featureName: feature.name,
      files: feature.sections.map((s) => s.path),
      findings: feature.sections.reduce((n, s) => n + s.items.length, 0),
      body: buildGroupBody(def, ctx, maxChars),
    });
    fullParts.push(`## ${title}\n\n${buildGroupBody(def, ctx, Infinity)}`);
  }
  const total = groups.reduce((n, g) => n + g.findings, 0);
  const full = total === 0
    ? `No surviving or uncovered mutants. 🎉\n${outdatedNote(staleAll.map((path) => ({ path, old: openSurvivors(live[path]).length })).filter((o) => o.old > 0))}`
    : `${fullParts.join('\n')}\n`;
  return { entries: paths.length, untested, stale, groups, full };
}

const VALUE_FLAGS = ['plan-sync', 'out-dir', 'out', 'max-chars', 'max-creates', 'source-root', 'test-root', 'tools-json'];

export function parseArgs(argv, cwd = process.cwd()) {
  const raw = { results: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`unexpected argument "${arg}"`);
    const name = arg.slice(2);
    if (name === 'dry-run') raw[name] = true;
    else if (name === 'results') {
      const before = raw.results.length;
      while (i + 1 < argv.length && !argv[i + 1].startsWith('--')) raw.results.push(argv[++i]);
      if (raw.results.length === before) throw new Error('--results needs a value');
    } else if (VALUE_FLAGS.includes(name)) {
      if (argv[i + 1] === undefined) throw new Error(`--${name} needs a value`);
      raw[name] = argv[++i];
    } else throw new Error(`unknown flag ${arg}`);
  }
  const int = (name, fallback, min) => {
    if (raw[name] === undefined) return fallback;
    const n = Number(raw[name]);
    if (!Number.isInteger(n) || n < min) throw new Error(`--${name} must be an integer of at least ${min}, got "${raw[name]}"`);
    return n;
  };
  if (!raw['out-dir']) throw new Error('--out-dir is required');
  if (!raw['plan-sync'] && raw.results.length === 0) throw new Error('build mode needs --results FILE...; plan mode needs --plan-sync issues.json');
  if (raw['plan-sync'] && raw.results.length > 0) throw new Error('choose build mode (--results) or plan mode (--plan-sync)');
  const testRoot = resolve(cwd, raw['test-root'] ?? '.');
  return {
    results: raw.results.map((f) => resolve(cwd, f)),
    planSync: raw['plan-sync'] ? resolve(cwd, raw['plan-sync']) : null,
    outDir: resolve(cwd, raw['out-dir']),
    out: raw.out ? resolve(cwd, raw.out) : null,
    dryRun: Boolean(raw['dry-run']),
    maxChars: int('max-chars', DEFAULT_MAX_CHARS, 1),
    maxCreates: int('max-creates', DEFAULT_MAX_CREATES, 0),
    testRoot,
    sourceRoot: resolve(cwd, raw['source-root'] ?? join(testRoot, '../buddy')),
    toolsJson: resolve(cwd, raw['tools-json'] ?? join(testRoot, '../dotnet-tools.json')),
  };
}

const emptyStoreError = () => new Error('the merged results store has no entries (every shard died before saving?); nothing is planned');

function build(opts, env, stdout) {
  const store = mergeStores(opts.results.map((f) => readResults(f)));
  const { files } = planAll({ sourceRoot: opts.sourceRoot, testRoot: opts.testRoot, toolsJson: opts.toolsJson });
  const built = buildBackendIssues(store, files, {
    maxChars: opts.maxChars,
    repo: env.GITHUB_REPOSITORY,
    sha: env.GITHUB_SHA,
    server: env.GITHUB_SERVER_URL || undefined,
    runId: env.GITHUB_RUN_ID,
  });
  if (built.entries === 0) throw emptyStoreError();
  mkdirSync(opts.outDir, { recursive: true });
  const manifest = {
    label: LABEL,
    scope: 'backend',
    entries: built.entries,
    groups: [],
    untested: built.untested,
    stale: built.stale,
  };
  built.groups.forEach((g, i) => {
    const file = `${String(i).padStart(3, '0')}-${groupSlug(g.key)}.md`;
    writeFileSync(join(opts.outDir, file), g.body);
    manifest.groups.push({ key: g.key, title: g.title, file, findings: g.findings });
  });
  writeFileSync(join(opts.outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (opts.out) writeFileSync(opts.out, built.full);
  stdout.write(`${built.groups.length} group(s), ${built.groups.reduce((n, g) => n + g.findings, 0)} finding(s), ${built.untested.length} untested, ${built.stale.length} stale, ${built.entries} entries\n`);
  return manifest;
}

function plan(opts, stdout) {
  const manifest = JSON.parse(readFileSync(join(opts.outDir, 'manifest.json'), 'utf8'));
  if (!manifest.entries) throw emptyStoreError();
  const withBodies = {
    ...manifest,
    groups: manifest.groups.map((g) => ({ ...g, body: readFileSync(join(opts.outDir, g.file), 'utf8') })),
  };
  const issues = JSON.parse(readFileSync(opts.planSync, 'utf8'));
  const actions = planSync(withBodies, issues, new Set(manifest.untested ?? []), {
    scope: 'backend',
    maxCreates: opts.maxCreates,
    staleFiles: new Set(manifest.stale ?? []),
  });
  stdout.write(opts.dryRun ? `${formatPlan(actions)}\n` : `${JSON.stringify(actions, null, 2)}\n`);
  return actions;
}

export function main(argv, { cwd = process.cwd(), env = process.env, stdout = process.stdout } = {}) {
  const opts = parseArgs(argv, cwd);
  return opts.planSync ? plan(opts, stdout) : build(opts, env, stdout);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`issues.mjs: ${err.message}`);
    process.exit(2);
  }
}
