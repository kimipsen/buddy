// Tests of issues.mjs: the backend side of the mutation issue sync (#431). Everything runs for real on
// a temp source/test tree and hand-written results stores; nothing is faked except the GitHub issue
// list, which is plain data. These tests must not read SHARD, SHARDS or MAX_FILES (they run in every
// nightly shard), and the CLI test sets GITHUB_REPOSITORY and GITHUB_SHA itself.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { filesListedIn, markerKeyOf, scopeOf } from '../../../frontend/buddy/scripts/mutation-issue.mjs';
import { BACKEND_SCOPE, buildBackendIssues, main, parseArgs } from './issues.mjs';
import { planAll } from './lib/plan.mjs';
import { fact, makeTree } from './lib/tree.testutil.mjs';

const trees = [];
const dirs = [];
after(() => {
  trees.forEach((t) => t.cleanup());
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'issues-'));
  dirs.push(d);
  return d;
};

const SOURCES = {
  'src/Features/Mealplans/CreateMeal/CreateMeal.Handler.cs': 'class A {}',
  'src/Features/Mealplans/ListMeals/ListMeals.Handler.cs': 'class B {}',
  'src/Common/Idempotency/Idem.cs': 'class I {}',
  'src/Features/Clean/Use/Clean.cs': 'class C {}',
  'src/Program.cs': 'class P {}',
  'tests/Features/Mealplans/T.cs': fact('Features.Mealplans'),
  'tests/Common/T.cs': fact('Common'),
  'tests/Features/Clean/T.cs': fact('Features.Clean'),
  'tools.json': JSON.stringify({ tools: { 'dotnet-stryker': { version: '5.2.0' } } }),
};
const M1 = 'Features/Mealplans/CreateMeal/CreateMeal.Handler.cs';
const M2 = 'Features/Mealplans/ListMeals/ListMeals.Handler.cs';
const IDEM = 'Common/Idempotency/Idem.cs';
const CLEAN = 'Features/Clean/Use/Clean.cs';
const ROOT = 'Program.cs';

function fixture() {
  const t = makeTree(SOURCES);
  trees.push(t);
  const paths = { sourceRoot: `${t.root}/src`, testRoot: `${t.root}/tests`, toolsJson: `${t.root}/tools.json` };
  const files = planAll(paths).files;
  const fp = Object.fromEntries(files.map((f) => [f.path, f.fingerprint]));
  return { t, paths, files, fp };
}

const counts = (o = {}) => ({ killed: 0, timeout: 0, survived: 0, noCoverage: 0, notVerified: 0, compileError: 0, ignored: 0, ...o });
const surv = (line, mutator = 'Boolean', status = 'Survived') => ({ line, mutator, original: 'true', replacement: 'false', status, by: null });
const entry = (fingerprint, survivors = [], testedAt = '2027-01-01T02:00:00Z', extra = {}) => ({
  fingerprint,
  testedAt,
  counts: counts({ killed: 5, survived: survivors.filter((s) => s.status === 'Survived').length }),
  survivors,
  ...extra,
});
const issue = (number, body, { state = 'open', title = 'x', createdAt = '2027-01-01' } = {}) => ({ number, state, title, body, createdAt });

describe('buildBackendIssues', () => {
  test('groups by feature: two use cases are one group, Common/X and the root file their own, clean features none', () => {
    const { files, fp } = fixture();
    const store = {
      [M1]: entry(fp[M1], [surv(3)]),
      [M2]: entry(fp[M2], [surv(9)]),
      [IDEM]: entry(fp[IDEM], [surv(1)]),
      [ROOT]: entry(fp[ROOT], [surv(2)]),
      [CLEAN]: entry(fp[CLEAN], []),
    };
    const built = buildBackendIssues(store, files);
    assert.deepEqual(built.groups.map((g) => g.key), [
      'backend/(root)', 'backend/Common/Idempotency', 'backend/Features/Mealplans',
    ]);
    const meal = built.groups.find((g) => g.key === 'backend/Features/Mealplans');
    assert.deepEqual(meal.files, [M1, M2]);
    assert.equal(meal.findings, 2);
    assert.equal(meal.title, 'Backend mutation testing findings (Features/Mealplans)');
    assert.equal(built.groups[0].title, 'Backend mutation testing findings (root files)');
    assert.equal(built.entries, 5);
    assert.deepEqual(built.untested, []);
    assert.deepEqual(built.stale, []);
  });

  test('lists only open survivors: a re-check kill is not listed, and unverified mutants are not either', () => {
    const { files, fp } = fixture();
    const store = {
      [M1]: entry(fp[M1], [surv(3), surv(4, 'Boolean', 'Killed'), surv(5, 'Boolean', 'NoCoverage')], undefined, {
        unverified: [surv(7, 'Boolean', 'NoCoverage')],
      }),
    };
    const { groups } = buildBackendIssues(store, files);
    assert.equal(groups[0].findings, 2);
    assert.match(groups[0].body, /L3/);
    assert.match(groups[0].body, /L5/);
    assert.doesNotMatch(groups[0].body, /L4/);
    assert.doesNotMatch(groups[0].body, /L7/);
  });

  test('body: scope and group markers first, survivors sorted by line, links use src/backend/buddy and the sha', () => {
    const { files, fp } = fixture();
    const store = { [M1]: entry(fp[M1], [surv(30, 'Zeta'), surv(3, 'Alpha'), surv(30, 'Beta')]) };
    const sha = 'abcdef1234567890';
    const { groups } = buildBackendIssues(store, files, { repo: 'o/r', sha, runId: '77' });
    const body = groups[0].body;
    const at = (text) => body.indexOf(text);
    assert.ok(at(BACKEND_SCOPE.scopeMarker) >= 0);
    assert.ok(at(BACKEND_SCOPE.scopeMarker) < at('<!-- mutation-group: backend/Features/Mealplans -->'));
    assert.ok(at('<!-- mutation-group: backend/Features/Mealplans -->') < at('### `'));
    assert.ok(at('`Alpha`') < at('`Beta`') && at('`Beta`') < at('`Zeta`'));
    assert.ok(body.includes(`https://github.com/o/r/blob/${sha}/src/backend/buddy/${M1}#L3`));
    assert.match(body, /`true` → `false`/);
    assert.match(body, /Generated from `abcdef1`.*\/o\/r\/actions\/runs\/77/s);
    assert.match(body, /Feature `Features\/Mealplans` \(1 file\(s\), 3 finding\(s\) in this issue\)/);
  });

  test('without repo and sha the line numbers are plain text', () => {
    const { files, fp } = fixture();
    const { groups } = buildBackendIssues({ [M1]: entry(fp[M1], [surv(3)]) }, files);
    assert.match(groups[0].body, /- \[ \] L3:/);
  });

  test('stale file: named with its old count, not listed; the feature keeps its live files; zero-survivor stale files are ignored', () => {
    const { files, fp } = fixture();
    const store = {
      [M1]: entry('old-fingerprint', [surv(3), surv(4)]),
      [M2]: entry(fp[M2], [surv(9)]),
      [IDEM]: entry('old-fingerprint', []),
    };
    const built = buildBackendIssues(store, files);
    assert.deepEqual(built.stale, [M1]);
    assert.deepEqual(built.groups.map((g) => g.key), ['backend/Features/Mealplans']);
    const body = built.groups[0].body;
    assert.deepEqual(filesListedIn(body), [M1, M2]); // the note first, then the sections
    assert.match(body, new RegExp(`\`${M1}\` \\(2 before the change\\)`));
    assert.doesNotMatch(body, /L3:/);
    assert.doesNotMatch(body, new RegExp(IDEM));
  });

  test('a feature whose only findings are in stale files has no group', () => {
    const { files, fp } = fixture();
    const built = buildBackendIssues({ [M1]: entry('old', [surv(3)]), [M2]: entry(fp[M2], []) }, files);
    assert.deepEqual(built.groups, []);
    assert.deepEqual(built.stale, [M1]);
  });

  test('untested: a mutable file with no entry; a deleted file in the store is dropped', () => {
    const { files, fp } = fixture();
    const store = { [M1]: entry(fp[M1], [surv(3)]), 'Gone/Deleted.cs': entry('x', [surv(1)]) };
    const built = buildBackendIssues(store, files);
    assert.equal(built.entries, 1);
    assert.deepEqual(built.untested, [CLEAN, IDEM, M2, ROOT].toSorted());
    assert.deepEqual(built.groups.map((g) => g.key), ['backend/Features/Mealplans']);
  });

  test('the body says which mutator name a disable comment takes, since the listed one is ignored', () => {
    const { files, fp } = fixture();
    const { groups } = buildBackendIssues({ [M1]: entry(fp[M1], [surv(3, 'Block removal mutation')]) }, files);
    assert.match(groups[0].body, /`Block removal mutation`/);
    assert.match(groups[0].body, /short name \(.*`Block`.*\), not the name in the list/);
  });

  test('body size: a feature with many survivors is cut under 60000 characters with a note naming the artifact; the full output is uncut', () => {
    const { files, fp } = fixture();
    const many = Array.from({ length: 2000 }, (_, i) => surv(i + 1, `Mutator${i}`));
    const store = { [M1]: entry(fp[M1], many) };
    const { groups, full } = buildBackendIssues(store, files);
    assert.ok(groups[0].body.length <= 60000);
    assert.ok(groups[0].body.length < 65536);
    assert.match(groups[0].body, /more findings of this file are in `backend-mutation-findings\.md` in the run's `backend-mutation-findings` artifact/);
    assert.ok(full.includes('`Mutator1999`'));
    assert.ok(!groups[0].body.includes('`Mutator1999`'));
    assert.ok(full.length > 60000);
    const small = buildBackendIssues(store, files, { maxChars: 3000 });
    assert.ok(small.groups[0].body.length <= 3000);
  });
});

describe('manifest key round trip', () => {
  test('a body carries the full backend key and scope; the title has no backend/ prefix', () => {
    const { files, fp } = fixture();
    const g = buildBackendIssues({ [M1]: entry(fp[M1], [surv(3)]) }, files).groups[0];
    assert.equal(markerKeyOf(g.body), 'backend/Features/Mealplans');
    assert.equal(scopeOf(g.body), 'backend');
    assert.ok(!g.title.includes('backend/'));
  });
});

// CLI runs: a temp tree, hand-written results, then plan mode over hand-written issues.
describe('CLI', () => {
  const ENV = { GITHUB_REPOSITORY: 'o/r', GITHUB_SHA: '0123456789abcdef' };
  const sink = () => {
    let text = '';
    return { write: (s) => { text += s; }, get text() { return text; } };
  };

  function runBuild(store, { extra = [], resultsFiles } = {}) {
    const fx = fixture();
    const dir = tmp();
    const results = resultsFiles ?? [join(dir, 'r1.json')];
    if (!resultsFiles) writeFileSync(results[0], JSON.stringify(store(fx.fp)));
    const out = sink();
    const args = [
      '--results', ...results, '--out-dir', join(dir, 'out'), '--out', join(dir, 'full.md'),
      '--source-root', fx.paths.sourceRoot, '--test-root', fx.paths.testRoot, '--tools-json', fx.paths.toolsJson, ...extra,
    ];
    main(args, { cwd: dir, env: ENV, stdout: out });
    return { ...fx, dir, outDir: join(dir, 'out'), stdout: out };
  }

  const plan = (run, issues, extra = []) => {
    const file = join(run.dir, `issues-${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(file, JSON.stringify(issues));
    const out = sink();
    const args = ['--plan-sync', file, '--out-dir', run.outDir, ...extra];
    main(args, { cwd: run.dir, env: ENV, stdout: out });
    return out.text;
  };
  const planJson = (...a) => JSON.parse(plan(...a));
  const body = (run, i = 0) => {
    const manifest = JSON.parse(readFileSync(join(run.outDir, 'manifest.json'), 'utf8'));
    return readFileSync(join(run.outDir, manifest.groups[i].file), 'utf8');
  };

  test('build writes manifest.json, bodies and the uncut --out file', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]), [IDEM]: entry(fp[IDEM], [surv(1)]), [M2]: entry(fp[M2], []) }));
    const manifest = JSON.parse(readFileSync(join(run.outDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.scope, 'backend');
    assert.equal(manifest.label, 'mutation-testing');
    assert.equal(manifest.entries, 3);
    assert.deepEqual(manifest.groups.map((g) => [g.key, g.file, g.findings]), [
      ['backend/Common/Idempotency', '000-backend-Common-Idempotency.md', 1],
      ['backend/Features/Mealplans', '001-backend-Features-Mealplans.md', 1],
    ]);
    assert.deepEqual(manifest.untested, [CLEAN, ROOT]);
    assert.deepEqual(manifest.stale, []);
    assert.match(readFileSync(join(run.dir, 'full.md'), 'utf8'), /Features\/Mealplans/);
    assert.match(body(run, 1), /blob\/0123456789abcdef\/src\/backend\/buddy\/Features\/Mealplans/);
    assert.match(run.stdout.text, /2 group\(s\)/);
  });

  test('a listed path round-trips through filesListedIn and matches a path from planAll', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]) }));
    const listed = filesListedIn(body(run));
    assert.deepEqual(listed, [M1]);
    assert.ok(run.files.some((f) => f.path === listed[0]));
  });

  test('planning: create, edit, close, reopen+edit and a cap of 25', () => {
    const run = runBuild((fp) => ({
      [M1]: entry(fp[M1], [surv(3)]), [IDEM]: entry(fp[IDEM], [surv(1)]), [ROOT]: entry(fp[ROOT], []),
      [M2]: entry(fp[M2], []), [CLEAN]: entry(fp[CLEAN], []),
    }));
    // nothing exists yet
    assert.deepEqual(planJson(run, []).map((a) => [a.type, a.key]), [
      ['create', 'backend/Common/Idempotency'], ['create', 'backend/Features/Mealplans'],
    ]);
    // edit an open one (stale text), reopen a closed one, close one without findings
    const actions = planJson(run, [
      issue(5, `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/Mealplans -->\nold`),
      issue(6, `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Common/Idempotency -->\nold`, { state: 'closed' }),
      issue(7, `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/Gone -->\nold`),
    ]);
    assert.deepEqual(actions.map((a) => [a.type, a.number ?? null, a.key]), [
      ['reopen+edit', 6, 'backend/Common/Idempotency'],
      ['edit', 5, 'backend/Features/Mealplans'],
      ['close', 7, 'backend/Features/Gone'],
    ]);
    // an issue that is already up to date is skipped
    const current = { number: 9, state: 'open', createdAt: '2027-01-01', title: 'Backend mutation testing findings (Features/Mealplans)', body: body(run, 1) };
    assert.equal(planJson(run, [current]).find((a) => a.key === 'backend/Features/Mealplans').type, 'skip');
  });

  test('cap: 30 new features give 25 create and 5 defer; reopen+edit does not count against the cap', () => {
    const fx = fixture();
    const dir = tmp();
    const store = {};
    // 30 extra features need 30 extra source files
    for (let i = 0; i < 30; i++) fx.t.write(`src/Features/F${String(i).padStart(2, '0')}/U/X.cs`, 'class X {}');
    const { files } = planAll(fx.paths);
    for (const f of files) store[f.path] = entry(f.fingerprint, [surv(1)]);
    writeFileSync(join(dir, 'r.json'), JSON.stringify(store));
    const out = sink();
    const common = ['--source-root', fx.paths.sourceRoot, '--test-root', fx.paths.testRoot, '--tools-json', fx.paths.toolsJson];
    main(['--results', join(dir, 'r.json'), '--out-dir', join(dir, 'out'), ...common], { cwd: dir, env: ENV, stdout: out });
    const run = { dir, outDir: join(dir, 'out') };
    const closedDup = issue(3, '<!-- mutation-scope: backend -->\n<!-- mutation-group: backend/Features/F00 -->\n', { state: 'closed' });
    const actions = planJson(run, [closedDup], ['--max-creates', '25']);
    const count = (type) => actions.filter((a) => a.type === type).length;
    assert.equal(count('reopen+edit'), 1);
    assert.equal(count('create'), 25);
    assert.equal(count('defer'), actions.length - 26);
    assert.ok(count('defer') >= 5);
  });

  test('untested: an open issue that lists an untested file is skipped, never edited or closed', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]) }));
    const listing = `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/Gone -->\n\n### \`${IDEM}\` (1)\n`;
    const other = `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/Other -->\n\n### \`Features/Other/Old.cs\` (1)\n`;
    const actions = planJson(run, [issue(4, listing), issue(8, other)]);
    const byKey = Object.fromEntries(actions.map((a) => [a.key, a]));
    assert.equal(byKey['backend/Features/Gone'].type, 'skip');
    assert.match(byKey['backend/Features/Gone'].reason, /1 listed file\(s\) not tested yet/);
    assert.equal(byKey['backend/Features/Other'].type, 'close');
  });

  test('stale: an open issue for a stale-only feature is skipped, not closed; with live findings it is still edited', () => {
    const run = runBuild((fp) => ({
      [M1]: entry('old', [surv(3)]), [M2]: entry(fp[M2], []),
      [IDEM]: entry(fp[IDEM], [surv(1)]), [ROOT]: entry(fp[ROOT], []), [CLEAN]: entry(fp[CLEAN], []),
    }));
    const manifest = JSON.parse(readFileSync(join(run.outDir, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.stale, [M1]);
    const mk = (key, file) => `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: ${key} -->\n\n### \`${file}\` (2)\n`;
    const actions = planJson(run, [issue(1, mk('backend/Features/Mealplans', M1)), issue(2, mk('backend/Common/Idempotency', IDEM))]);
    const byKey = Object.fromEntries(actions.map((a) => [a.key, a]));
    assert.equal(byKey['backend/Features/Mealplans'].type, 'skip');
    assert.match(byKey['backend/Features/Mealplans'].reason, /1 listed file\(s\) changed since their last test/);
    assert.equal(byKey['backend/Common/Idempotency'].type, 'edit');
  });

  test('separation: frontend issues are never edited, closed or reopened, also with a backend-looking title', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]) }));
    const frontend = [
      issue(1, '<!-- mutation-group: core -->\n\n### `src/app/core/a.ts` (1)\n', { title: 'Frontend mutation testing findings (core)' }),
      issue(2, '<!-- mutation-group: Features/Mealplans -->\n', { title: 'Backend mutation testing findings (Features/Mealplans)' }),
      issue(3, '<!-- mutation-group: core.b -->\n', { state: 'closed' }),
    ];
    const actions = planJson(run, frontend);
    assert.deepEqual(actions.map((a) => [a.type, a.key]), [['create', 'backend/Features/Mealplans']]);
  });

  test('two open backend issues with the same key: the lowest number wins, the other is untouched', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]) }));
    const text = (n) => issue(n, `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/Mealplans -->\nold`);
    const actions = planJson(run, [text(12), text(4)]);
    assert.deepEqual(actions.map((a) => [a.type, a.number]), [['edit', 4]]);
  });

  test('dry run prints one readable line per action', () => {
    const run = runBuild((fp) => ({ [M1]: entry(fp[M1], [surv(3)]) }));
    assert.equal(plan(run, [], ['--dry-run']), 'create backend/Features/Mealplans: no issue for this group yet\n');
  });

  test('failed shards: a store with entries and no groups exits normally; the issue listing an untested file is skipped, the other closed', () => {
    const run = runBuild((fp) => ({ [CLEAN]: entry(fp[CLEAN], []) }));
    const manifest = JSON.parse(readFileSync(join(run.outDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.entries, 1);
    assert.deepEqual(manifest.groups, []);
    assert.ok(manifest.untested.includes(M1));
    const mk = (key, file) => `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: ${key} -->\n\n### \`${file}\` (1)\n`;
    const actions = planJson(run, [issue(1, mk('backend/Features/Mealplans', M1)), issue(2, mk('backend/Features/Done', 'Features/Done/Z.cs'))]);
    assert.deepEqual(actions.map((a) => [a.type, a.number]), [['skip', 1], ['close', 2]]);
  });

  test('empty store: build and plan mode both fail (exit 2 from the CLI) and plan nothing', () => {
    const fx = fixture();
    const dir = tmp();
    writeFileSync(join(dir, 'empty.json'), '{}');
    const common = ['--source-root', fx.paths.sourceRoot, '--test-root', fx.paths.testRoot, '--tools-json', fx.paths.toolsJson];
    const build = ['--results', join(dir, 'empty.json'), join(dir, 'missing.json'), '--out-dir', join(dir, 'out'), ...common];
    assert.throws(() => main(build, { cwd: dir, env: ENV, stdout: sink() }), /no entries/);
    // plan mode reads `entries: 0` from a manifest
    const outDir = join(dir, 'planned');
    writeFileSync(join(dir, 'issues.json'), JSON.stringify([issue(1, `${BACKEND_SCOPE.scopeMarker}\n<!-- mutation-group: backend/Features/X -->\n`)]));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'manifest.json'), JSON.stringify({ entries: 0, groups: [], untested: [M1], stale: [] }));
    const out = sink();
    assert.throws(() => main(['--plan-sync', join(dir, 'issues.json'), '--out-dir', outDir], { cwd: dir, env: ENV, stdout: out }), /no entries/);
    assert.equal(out.text, '');
  });

  test('the script as a process exits 2 with a one-line message on a usage error and on an empty store', async () => {
    const { spawnSync } = await import('node:child_process');
    const script = new URL('./issues.mjs', import.meta.url).pathname;
    const bad = spawnSync(process.execPath, [script, '--bogus'], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^issues\.mjs: unknown flag --bogus\n$/);
    const fx = fixture();
    const dir = tmp();
    writeFileSync(join(dir, 'e.json'), '{}');
    const empty = spawnSync(process.execPath, [
      script, '--results', join(dir, 'e.json'), '--out-dir', join(dir, 'o'),
      '--source-root', fx.paths.sourceRoot, '--test-root', fx.paths.testRoot, '--tools-json', fx.paths.toolsJson,
    ], { encoding: 'utf8' });
    assert.equal(empty.status, 2);
    assert.equal(empty.stderr.trim().split('\n').length, 1);
  });
});

describe('parseArgs', () => {
  test('defaults follow batch.mjs: source-root ../buddy, tools ../dotnet-tools.json, 60000 chars, no cap', () => {
    const o = parseArgs(['--results', 'a.json', 'b.json', '--out-dir', 'o'], '/w/x/buddy.IntegrationTests');
    assert.deepEqual(o.results, ['/w/x/buddy.IntegrationTests/a.json', '/w/x/buddy.IntegrationTests/b.json']);
    assert.equal(o.sourceRoot, '/w/x/buddy');
    assert.equal(o.toolsJson, '/w/x/dotnet-tools.json');
    assert.equal(o.testRoot, '/w/x/buddy.IntegrationTests');
    assert.equal(o.maxChars, 60000);
    assert.equal(o.maxCreates, Infinity);
  });

  test('repeated --results and the usual errors', () => {
    assert.equal(parseArgs(['--results', 'a', '--results', 'b', '--out-dir', 'o'], '/c').results.length, 2);
    assert.throws(() => parseArgs(['--results', 'a'], '/c'), /--out-dir is required/);
    assert.throws(() => parseArgs(['--out-dir', 'o'], '/c'), /build mode needs/);
    assert.throws(() => parseArgs(['--plan-sync', 'i', '--results', 'a', '--out-dir', 'o'], '/c'), /choose build mode/);
    assert.throws(() => parseArgs(['--plan-sync', 'i', '--out-dir', 'o', '--max-creates', 'x'], '/c'), /--max-creates/);
    assert.throws(() => parseArgs(['--out-dir'], '/c'), /needs a value/);
    assert.throws(() => parseArgs(['stray'], '/c'), /unexpected argument/);
  });
});
