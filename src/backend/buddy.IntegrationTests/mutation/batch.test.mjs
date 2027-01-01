// Tests of the nightly backend mutation batch CLI (batch.mjs).
//
// WHAT IS FAKED: the Stryker process and its report. `fixtures/stub-stryker.mjs` stands in for
// run-stryker.sh and writes a made-up report, so none of these tests runs Stryker, builds the backend
// or needs Docker. A green run therefore says the CLI's own logic is right; it does not say Stryker
// behaves as the stub does. `fixtures/createchild-report.json`, a trimmed report of a real run, keeps
// the report parser and the span builder honest.
//
// WHAT IS REAL: file discovery and test selection on a temp tree, fingerprints, scoped-config.mjs,
// the progress and results files, the budget and deadline handling, and process-group kill (the stub
// spawns a child, so there is a process tree to stop).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { makeTree } from './lib/tree.testutil.mjs';
import { offsetOf, parseArgs, readCoverage, run, spanOf, spanPattern } from './batch.mjs';
import { reduceReport } from './lib/results.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const STUB = join(here, 'fixtures', 'stub-stryker.mjs');

const fact = (ns) => `namespace buddy.IntegrationTests.${ns};\npublic class T { [Fact] public void A() {} }\n`;
const base = {
  'buddy.IntegrationTests/stryker-config.json': JSON.stringify({ 'stryker-config': { concurrency: 8, 'coverage-analysis': 'perTest', solution: '../backend.slnx', mutate: ['**/*.cs', '!**/obj/**/*.cs'], reporters: ['Progress'] } }),
  'dotnet-tools.json': JSON.stringify({ tools: { 'dotnet-stryker': { version: '5.2.0' } } }),
  'buddy/Features/D1/U/A.cs': 'class A {}',
  'buddy/Features/D2/U/B.cs': 'class B {}',
  'buddy/Features/D3/U/C.cs': 'class C {}',
  'buddy/Loose.cs': 'class L {}',
  'buddy.IntegrationTests/Features/D1/U/T.cs': fact('Features.D1.U'),
  'buddy.IntegrationTests/Features/D2/U/T.cs': fact('Features.D2.U'),
  'buddy.IntegrationTests/Features/D3/U/T.cs': fact('Features.D3.U'),
  'buddy.IntegrationTests/SnapshotTests/S.cs': fact('SnapshotTests'),
};

let tree;
let log;
let pids;
const quiet = { log: () => {}, out: { write: () => {} } };

beforeEach(() => {
  tree = makeTree(base);
  log = join(tree.root, 'stub.log');
  pids = join(tree.root, 'stub.pids');
});
afterEach(() => tree.cleanup());

// The nightly job sets STRYKER_SKIP_INSTRUMENTED_CHECK for the steps that also run these tests; a test that
// wants it sets it itself.
const { STRYKER_SKIP_INSTRUMENTED_CHECK: _jobValue, ...outerEnv } = process.env;
const env = (extra = {}) => ({ ...outerEnv, BATCH_STRYKER_RUNNER: STUB, BATCH_INSTRUMENTED_CHECK: 'true', STUB_LOG: log, STUB_PIDS: pids, BATCH_KILL_GRACE_MS: '300', GITHUB_ACTIONS: '', ...extra });
const args = (...more) => ['--test-root', join(tree.root, 'buddy.IntegrationTests'), '--reports-dir', join(tree.root, 'reports'), '--concurrency', '2', ...more];
const go = (more, opts = {}) => run(args(...more), { cwd: tree.root, env: env(opts.env), signal: opts.signal, ...quiet, log: opts.log ?? quiet.log });
const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const progressOf = () => readFileSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress'), 'utf8').trim().split('\n').map((l) => l.split(' ')[0]);
const cutOffFile = () => join(tree.root, 'buddy.IntegrationTests/.backend-mutation-cut-off.json');
const cutOff = () => JSON.parse(readFileSync(cutOffFile(), 'utf8'));
const results = () => JSON.parse(readFileSync(join(tree.root, 'buddy.IntegrationTests/backend-mutation-results.json'), 'utf8'));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (cond, ms = 10000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('arguments', () => {
  it('parses flags and rejects the unknown, the malformed and the contradictory', () => {
    const o = parseArgs(['--shard', '2', '--shards', '8', '--max-files', '30', '--rerun-changed', '--dry-run'], '/x');
    assert.deepEqual([o.shard, o.shards, o.maxFiles, o.rerunChanged, o.mode], [2, 8, 30, true, 'dry-run']);
    assert.throws(() => parseArgs(['--bogus']), /unknown flag/);
    assert.throws(() => parseArgs(['--shards', 'x']), /positive integer/);
    assert.throws(() => parseArgs(['--shard', '3', '--shards', '2']), /outside/);
    assert.throws(() => parseArgs(['--status', '--reset']), /choose one/);
    assert.throws(() => parseArgs(['--max-files']), /needs a value/);
  });

  it('--max-batch-minutes defaults to 75 % of --max-minutes (rounded down) and is clamped to the budget', () => {
    assert.equal(parseArgs([], '/x').maxBatchMinutes, 172);
    assert.equal(parseArgs(['--max-minutes', '100'], '/x').maxBatchMinutes, 75);
    assert.equal(parseArgs(['--max-minutes', '10', '--max-batch-minutes', '4.5'], '/x').maxBatchMinutes, 4.5);
    assert.equal(parseArgs(['--max-minutes', '10', '--max-batch-minutes', '50'], '/x').maxBatchMinutes, 10);
    assert.throws(() => parseArgs(['--max-batch-minutes', 'x']), /--max-batch-minutes must be a positive number/);
    assert.throws(() => parseArgs(['--max-batch-minutes', '0']), /positive number/);
    assert.throws(() => parseArgs(['--max-batch-minutes']), /needs a value/);
  });
});

describe('spans', () => {
  it('counts characters with LF line ends, 1-based line and column, end exclusive', () => {
    const source = 'ab\ncde\nf';
    assert.equal(offsetOf(source, { line: 1, column: 1 }), 0);
    assert.equal(offsetOf(source, { line: 2, column: 2 }), 4);
    assert.equal(spanOf(source, { start: { line: 2, column: 1 }, end: { line: 2, column: 4 } }), '{3..6}');
    assert.equal(spanPattern('X.cs', source, [{ start: { line: 1, column: 1 }, end: { line: 1, column: 3 } }, { start: { line: 3, column: 1 }, end: { line: 3, column: 2 } }]), 'X.cs{0..2}{7..8}');
  });

  it('matches the real CreateChild report: the text at each span is the text the report says was replaced', () => {
    const report = JSON.parse(readFileSync(join(here, 'fixtures', 'createchild-report.json'), 'utf8'));
    let checked = 0;
    for (const file of Object.values(report.files)) {
      for (const m of file.mutants) {
        const [a, b] = spanOf(file.source, m.location).match(/\d+/g).map(Number);
        assert.ok(b >= a);
        const lines = file.source.split('\n');
        const { start, end } = m.location;
        if (start.line === end.line) assert.equal(file.source.slice(a, b), lines[start.line - 1].slice(start.column - 1, end.column - 1));
        checked++;
      }
    }
    assert.ok(checked > 0);
  });

  it('reduces the real report: statuses add up and survivors are listed', () => {
    const report = JSON.parse(readFileSync(join(here, 'fixtures', 'createchild-report.json'), 'utf8'));
    const paths = Object.keys(report.files).map((k) => k.replace(`${report.projectRoot}/`, ''));
    const entries = reduceReport(report, paths.map((path) => ({ path, fingerprint: 'f' })), 't');
    const survivors = Object.values(entries).flatMap((e) => e.survivors);
    const total = Object.values(entries).reduce((n, e) => n + Object.values(e.counts).reduce((a, b) => a + b, 0), 0);
    const mutants = Object.values(report.files).flatMap((f) => f.mutants).length;
    assert.equal(total, mutants);
    assert.ok(survivors.every((s) => s.original.length > 0));
  });
});

describe('planning and reporting modes', () => {
  it('never lists Internal/Generated, *.g.cs or *.Designer.cs, and writes nothing in a dry run', async () => {
    tree.write('buddy/Internal/Generated/G.cs', 'class G {}');
    tree.write('buddy/Features/D1/U/X.g.cs', 'class X {}');
    tree.write('buddy/Features/D1/U/Y.Designer.cs', 'class Y {}');
    const lines = [];
    const r = await go(['--dry-run'], { log: (l) => lines.push(l) });
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 0);
    assert.match(lines.join('\n'), /4 file\(s\)|4 mutable file/);
    assert.doesNotMatch(lines.join('\n'), /Generated|\.g\.cs|Designer/);
    assert.equal(existsSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress')), false);
  });

  it('--status, --stale and --untested report; --reset removes both files', async () => {
    await go([]);
    const lines = [];
    await go(['--status'], { log: (l) => lines.push(l) });
    assert.match(lines[0], /covered: 4, stale: 0, untested: 0/);
    tree.write('buddy/Features/D1/U/A.cs', 'class A { int x; }');
    const stale = [];
    await go(['--stale'], { log: (l) => stale.push(l) });
    assert.deepEqual(stale, ['Features/D1/U/A.cs']);
    await go(['--reset']);
    assert.equal(existsSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress')), false);
  });
});

describe('runs', () => {
  it('tests every batch once, records every file, and a second run with nothing changed tests nothing and succeeds', async () => {
    const first = await go([]);
    assert.equal(first.exitCode, 0);
    assert.equal(calls().length, 4); // D1, D2, D3 and the loose file
    assert.deepEqual(progressOf().toSorted(), ['Features/D1/U/A.cs', 'Features/D2/U/B.cs', 'Features/D3/U/C.cs', 'Loose.cs']);
    const second = await go(['--rerun-changed']);
    assert.equal(second.exitCode, 0);
    assert.equal(calls().length, 4);
    assert.equal(second.batches.length, 0);
  });

  it('a changed source file re-tests that file only, and a changed test re-tests the files that select it', async () => {
    await go([]);
    tree.write('buddy/Features/D2/U/B.cs', 'class B { int changed; }');
    await go(['--rerun-changed']);
    const after = calls().slice(4);
    assert.equal(after.length, 1);
    assert.deepEqual(after[0].patterns, ['Features/D2/U/B.cs']);
    tree.write('buddy.IntegrationTests/Features/D3/U/T.cs', `${fact('Features.D3.U')}// edited\n`);
    await go(['--rerun-changed']);
    // the loose file selects the whole suite, so its fingerprint covers every test file too
    assert.deepEqual(calls().slice(5).map((c) => c.patterns), [['Features/D3/U/C.cs'], ['Loose.cs']]);
  });

  it('without --rerun-changed a changed file stays covered', async () => {
    await go([]);
    tree.write('buddy/Features/D2/U/B.cs', 'class B { int changed; }');
    await go([]);
    assert.equal(calls().length, 4);
  });

  it('prunes renamed and deleted files from both files', async () => {
    await go([]);
    rmSync(join(tree.root, 'buddy/Features/D3/U/C.cs'));
    tree.write('buddy/Features/D3/U/C2.cs', 'class C2 {}');
    await go(['--rerun-changed']);
    assert.ok(!progressOf().includes('Features/D3/U/C.cs'));
    assert.ok(progressOf().includes('Features/D3/U/C2.cs'));
    assert.ok(!('Features/D3/U/C.cs' in results()));
    assert.equal(calls().length, 5);
  });

  it('keeps batch reports under the reports directory, one folder per batch', async () => {
    await go([]);
    assert.ok(existsSync(join(tree.root, 'reports/batch-01/reports/mutation-report.json')));
    assert.ok(existsSync(join(tree.root, 'reports/batch-run.json')));
  });

  it('the shard flags split batches: two shards together cover everything exactly once', async () => {
    await go(['--shard', '1', '--shards', '2']);
    const first = calls().flatMap((c) => c.patterns);
    await go(['--shard', '2', '--shards', '2']);
    const all = calls().flatMap((c) => c.patterns);
    assert.equal(new Set(all).size, all.length);
    assert.equal(all.length, 4);
    assert.ok(first.length > 0 && first.length < 4);
  });

  it('stops before a batch when fewer than --min-batch-minutes are left', async () => {
    const r = await go(['--max-minutes', '1', '--min-batch-minutes', '5']);
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 0);
  });
});

describe('the survivor re-check', () => {
  it('re-tests the survivors against the wider filter by span and records those it kills as killed by the feature', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs' } });
    const c = calls();
    const d1 = c.filter((x) => x.patterns[0].startsWith('Features/D1/U/A.cs'));
    assert.equal(d1.length, 2);
    assert.equal(d1[0].filter, 'FullyQualifiedName~buddy.IntegrationTests.Features.D1.U.');
    assert.match(d1[1].filter, /SnapshotTests\./);
    assert.deepEqual(d1[1].patterns, ['Features/D1/U/A.cs{9..14}']);
    const entry = results()['Features/D1/U/A.cs'];
    assert.equal(entry.counts.survived, 0);
    assert.equal(entry.counts.killed, 2);
    assert.equal(entry.survivors[0].status, 'Killed');
    assert.equal(entry.survivors[0].by, 'feature');
  });

  it('keeps a mutant the wider filter does not kill as a survivor', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_STILL_SURVIVES: '1' } });
    const entry = results()['Features/D1/U/A.cs'];
    assert.equal(entry.counts.survived, 1);
    assert.equal(entry.survivors[0].status, 'Survived');
  });

  it('is skipped when the first-pass filter already is the re-check filter', async () => {
    await go([], { env: { STUB_SURVIVE: 'Loose.cs' } });
    assert.equal(calls().filter((c) => c.patterns[0].startsWith('Loose.cs')).length, 1);
    assert.equal(results()['Loose.cs'].counts.survived, 1);
  });

  it('falls back to a whole-file re-check when the spans are not honoured', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_NOSPAN: '1' } });
    const d1 = calls().filter((c) => c.patterns[0].startsWith('Features/D1/U/A.cs'));
    assert.equal(d1.length, 3);
    assert.deepEqual(d1[2].patterns, ['Features/D1/U/A.cs']);
    assert.equal(results()['Features/D1/U/A.cs'].survivors[0].by, 'feature');
  });

  it('does not credit a kill when the span run reports another mutant than the survivor', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_NESTED: '1', STUB_STILL_SURVIVES: '1' } });
    const entry = results()['Features/D1/U/A.cs'];
    assert.equal(entry.counts.survived, 1);
    assert.equal(entry.survivors[0].status, 'Survived');
    assert.equal(calls().filter((c) => c.patterns[0].startsWith('Features/D1/U/A.cs')).length, 3); // whole-file run too
  });

  it('does not repeat a whole-suite re-check for a survivor it reports as not verified', async () => {
    // code outside Features/ with tests of its own is re-checked against the whole suite (perTest)
    for (const [dir, file, text] of [['buddy/Common', 'X.cs', 'class X {}'], ['buddy.IntegrationTests/Common', 'T.cs', fact('Common')]]) {
      mkdirSync(join(tree.root, dir), { recursive: true });
      writeFileSync(join(tree.root, dir, file), text);
    }
    await go([], { env: { STUB_SURVIVE: 'Common/X.cs', STUB_RECHECK_NOCOVERAGE: '1' } });
    const x = calls().filter((c) => c.patterns[0].startsWith('Common/X.cs'));
    assert.deepEqual(x.map((c) => c.coverage), ['off', 'perTest']);
    const entry = results()['Common/X.cs'];
    assert.equal(entry.counts.survived, 1);
    assert.equal(entry.survivors[0].status, 'Survived');
    const row = JSON.parse(readFileSync(join(tree.root, 'reports/batch-run.json'), 'utf8')).batches.find((b) => b.key.startsWith('Common'));
    assert.equal(row.recheckInconclusive, 1);
  });

  it('a first batch whose re-check hits the deadline exits 1 and says that nothing was saved', async () => {
    const lines = [];
    const r = await go(['--max-minutes', '0.05', '--max-batch-minutes', '10', '--min-batch-minutes', '0.001'], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_HANG_RECHECK: '1' }, log: (l) => lines.push(l) });
    assert.equal(r.exitCode, 1);
    assert.equal(r.discarded, 'deadline');
    assert.match(lines.join('\n'), /no batch finished: Features\/D1\/U \(1 file\(s\)\) was cut off by the time budget and nothing was saved tonight; the file alone needs more than the budget/);
    assert.doesNotMatch(lines.join('\n'), /needs more than the budget \(/);
  });

  it('does not credit a kill when neither run settled the survivor', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_NOSPAN: '1', STUB_STILL_SURVIVES: '1' } });
    assert.equal(results()['Features/D1/U/A.cs'].counts.survived, 1);
  });
});

describe('coverage mode', () => {
  const batchRun = () => JSON.parse(readFileSync(join(tree.root, 'reports/batch-run.json'), 'utf8'));

  it('a filtered first pass runs with coverage off and logs it in the run label and the stub log', async () => {
    const lines = [];
    await go(['--shard', '1', '--shards', '1'], { log: (l) => lines.push(l), env: { STUB_FAIL: 'Features/D1' } });
    assert.ok(calls().filter((c) => c.filter).every((c) => c.coverage === 'off'));
    assert.match(lines.join('\n'), /batch Features\/D1\/U \[coverage off\] exited with status 1/);
  });

  it('a whole-suite first pass runs with perTest, and its NoCoverage mutants are "not verified", outside the score', async () => {
    const lines = [];
    await go([], { log: (l) => lines.push(l), env: { STUB_NOCOVERAGE: 'Loose.cs' } });
    assert.equal(calls().find((c) => c.patterns[0] === 'Loose.cs').coverage, 'perTest');
    const entry = results()['Loose.cs'];
    assert.equal(entry.counts.notVerified, 1);
    assert.equal(entry.counts.noCoverage, 0);
    assert.equal(entry.survivors.length, 0);
    assert.equal(entry.unverified[0].mutator, 'Linq');
    const loose = batchRun().batches.find((b) => b.key === 'Loose.cs');
    assert.deepEqual(loose.coverage, { first: 'perTest', recheck: null });
    assert.match(lines.find((l) => l.startsWith('done:')), /, 1 not verified/);
  });

  it('a filtered pass keeps NoCoverage exact: it is a no-coverage count and an open survivor', async () => {
    await go([], { env: { STUB_NOCOVERAGE: 'Features/D2' } });
    const entry = results()['Features/D2/U/B.cs'];
    assert.equal(entry.counts.noCoverage, 1);
    assert.equal(entry.counts.notVerified, 0);
    assert.equal(entry.survivors[0].status, 'NoCoverage');
    assert.equal(entry.unverified, undefined);
  });

  it('the done line has no "not verified" part when there is none', async () => {
    const lines = [];
    await go([], { log: (l) => lines.push(l) });
    assert.doesNotMatch(lines.find((l) => l.startsWith('done:')), /not verified|inconclusive/);
  });

  it('records the coverage of each pass in the batch-run.json row', async () => {
    await go([], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs' } });
    const d1 = batchRun().batches.find((b) => b.key === 'Features/D1/U');
    assert.deepEqual(d1.coverage, { first: 'off', recheck: 'off' });
    assert.equal(d1.recheckInconclusive, 0);
  });

  it('reads a generated config without a coverage-analysis key as off', () => {
    const f = join(tree.root, 'cfg.json');
    writeFileSync(f, JSON.stringify({ 'stryker-config': { mutate: ['x'] } }));
    assert.equal(readCoverage(f), 'off');
    writeFileSync(f, JSON.stringify({ 'stryker-config': { 'coverage-analysis': 'perTest' } }));
    assert.equal(readCoverage(f), 'perTest');
  });
});

describe('files without mutants', () => {
  it('records them as covered with zero counts, so they are not run again', async () => {
    const r = await go([], { env: { STUB_EMPTY: 'Features/D2' } });
    assert.equal(r.exitCode, 0);
    assert.equal(progressOf().length, 4);
    assert.equal(Object.values(results()['Features/D2/U/B.cs'].counts).reduce((a, b) => a + b, 0), 0);
    await go(['--rerun-changed']);
    assert.equal(calls().length, 4);
  });
});

describe('failed and discarded batches', () => {
  it('a failing batch is skipped, reported with the last lines, and the others still finish; the next run retries only it', async () => {
    const r = await go([], { env: { STUB_FAIL: 'Features/D2' } });
    assert.equal(r.exitCode, 1);
    assert.equal(r.failed.length, 1);
    assert.equal(r.failed[0].key, 'Features/D2/U');
    assert.ok(r.failed[0].tail.some((l) => l.includes('failing on purpose')));
    assert.deepEqual(progressOf().toSorted(), ['Features/D1/U/A.cs', 'Features/D3/U/C.cs', 'Loose.cs']);
    const retry = await go([]);
    assert.equal(retry.exitCode, 0);
    assert.deepEqual(calls().slice(-1)[0].patterns, ['Features/D2/U/B.cs']);
  });

  it('a first batch that hits the deadline with nothing saved exits 1 with the new message; a cap above the budget is clamped to the deadline', async () => {
    const lines = [];
    const r = await go(['--max-minutes', '0.03', '--max-batch-minutes', '10', '--min-batch-minutes', '0.001'], { env: { STUB_HANG: 'Features/D1' }, log: (l) => lines.push(l) });
    assert.equal(r.exitCode, 1);
    assert.equal(r.discarded, 'deadline');
    assert.equal(r.batches[0].reason, 'deadline');
    assert.match(lines.join('\n'), /no batch finished: .* cut off by the time budget and nothing was saved tonight/);
    assert.doesNotMatch(lines.join('\n'), /batch-budget|--max-batch-minutes/);
    assert.equal(readFileSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress'), 'utf8'), '');
    const [stub, child] = readFileSync(pids, 'utf8').split(' ').map(Number);
    assert.equal(alive(stub) || alive(child), false);
  });

  it('a deadline after finished batches exits 0 and keeps them', async () => {
    const r = await go(['--max-minutes', '0.05', '--max-batch-minutes', '10', '--min-batch-minutes', '0.001'], { env: { STUB_HANG: 'Features/D2' } });
    assert.equal(r.exitCode, 0);
    assert.equal(r.discarded, 'deadline');
    assert.deepEqual(progressOf(), ['Features/D1/U/A.cs']);
  });

  it('a batch that hits its cap is discarded as batch-budget and does not stop the later batches', async () => {
    const lines = [];
    const r = await go(['--max-minutes', '1', '--max-batch-minutes', '0.05', '--min-batch-minutes', '0.001'], { env: { STUB_HANG: 'Features/D1' }, log: (l) => lines.push(l) });
    assert.equal(r.exitCode, 0);
    assert.equal(r.discarded, 'batch-budget');
    assert.deepEqual(r.batches.map((b) => [b.key, b.status, b.reason]), [
      ['Features/D1/U', 'discarded', 'batch-budget'],
      ['Features/D2/U', 'finished', ''],
      ['Features/D3/U', 'finished', ''],
      ['Loose.cs', 'finished', ''],
    ]);
    assert.deepEqual(progressOf().toSorted(), ['Features/D2/U/B.cs', 'Features/D3/U/C.cs', 'Loose.cs']);
    const text = lines.join('\n');
    assert.doesNotMatch(text, /lower --max-files|no batch finished/);
    assert.match(text, /was cut off by its cap \(--max-batch-minutes 0\.05\)/);
    assert.match(text, /1 discarded \(batch-budget\), 0 not started/);
    assert.doesNotMatch(text, /::warning::/);
    const json = JSON.parse(readFileSync(join(tree.root, 'reports/batch-run.json'), 'utf8'));
    assert.equal(json.skipped, 0);
    assert.equal(json.discarded, 'batch-budget');
    const [stub, child] = readFileSync(pids, 'utf8').split(' ').map(Number);
    assert.equal(alive(stub) || alive(child), false, 'the whole process group of the capped batch is gone');
  });

  it('prints a ::warning:: for a cut-off only when GITHUB_ACTIONS is true', async () => {
    const lines = [];
    await go(['--max-minutes', '1', '--max-batch-minutes', '0.05', '--min-batch-minutes', '0.001'], { env: { STUB_HANG: 'Features/D1', GITHUB_ACTIONS: 'true' }, log: (l) => lines.push(l) });
    const warnings = lines.filter((l) => l.startsWith('::warning::'));
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /Features\/D1\/U .*cut off by its cap/);
    assert.ok(lines.includes(warnings[0].slice('::warning::'.length)), 'the plain log line is still there');
  });

  it('a cap hit in the re-check stage is a batch-budget discard too, and the run goes on', async () => {
    const r = await go(['--max-minutes', '1', '--max-batch-minutes', '0.05', '--min-batch-minutes', '0.001'], { env: { STUB_SURVIVE: 'Features/D1/U/A.cs', STUB_HANG_RECHECK: '1' } });
    assert.equal(r.exitCode, 0);
    assert.equal(r.batches[0].reason, 'batch-budget');
    assert.deepEqual(r.batches.slice(1).map((b) => b.status), ['finished', 'finished', 'finished']);
    assert.ok(!progressOf().includes('Features/D1/U/A.cs'));
  });

  it('a batch that is slow but under its cap finishes (the cap is in minutes)', async () => {
    const r = await go(['--max-minutes', '1', '--max-batch-minutes', '0.1', '--min-batch-minutes', '0.001'], { env: { STUB_DELAY_MS: '1000' } });
    assert.equal(r.exitCode, 0);
    assert.equal(r.discarded, null);
    assert.deepEqual(r.batches.map((b) => b.status), ['finished', 'finished', 'finished', 'finished']);
  });

  it('the last batch in the queue, not in the shard, keeps the whole remaining budget', async () => {
    await go([]);
    tree.write('buddy/Loose.cs', 'class L { int x; }');
    const r = await go(['--rerun-changed', '--max-minutes', '1', '--max-batch-minutes', '0.01', '--min-batch-minutes', '0.001'], { env: { STUB_DELAY_MS: '1500' } }); // the delay is longer than the 0.6 s cap
    assert.equal(r.exitCode, 0);
    assert.deepEqual(r.batches.map((b) => [b.key, b.status]), [['Loose.cs', 'finished']]);
  });

  it('a cut-off batch plus a failing batch exits 1 and keeps the failure', async () => {
    const r = await go(['--max-minutes', '1', '--max-batch-minutes', '0.05', '--min-batch-minutes', '0.001'], { env: { STUB_HANG: 'Features/D1', STUB_FAIL: 'Features/D2' } });
    assert.equal(r.exitCode, 1);
    assert.equal(r.failed.length, 1);
    const json = JSON.parse(readFileSync(join(tree.root, 'reports/batch-run.json'), 'utf8'));
    assert.equal(json.exitCode, 1);
    assert.equal(json.batches.filter((b) => b.status === 'failed').length, 1);
    assert.equal(json.batches.filter((b) => b.status === 'discarded').length, 1);
  });

  it('a batch too slow for the cap runs last and without the cap in the next run, and holds up nothing', async () => {
    const slow = { STUB_DELAY_MS: '1200' }; // every batch is slower than the 0.6 s cap
    const limits = ['--max-batch-minutes', '0.01', '--min-batch-minutes', '0.001'];
    const night1 = await go(['--max-minutes', '0.1', ...limits], { env: { ...slow } });
    assert.deepEqual(night1.batches.map((b) => [b.key, b.status]), [
      ['Features/D1/U', 'discarded'], ['Features/D2/U', 'discarded'], ['Features/D3/U', 'discarded'], ['Loose.cs', 'finished'],
    ]);
    assert.deepEqual(cutOff(), ['Features/D1/U', 'Features/D2/U', 'Features/D3/U']);
    const night2 = await go(['--max-minutes', '1', ...limits], { env: slow });
    assert.equal(night2.exitCode, 0);
    assert.deepEqual(night2.batches.map((b) => [b.key, b.status]), [
      ['Features/D1/U', 'finished'], ['Features/D2/U', 'finished'], ['Features/D3/U', 'finished'],
    ]);
    assert.deepEqual(cutOff(), []);
  });

  it('a batch that never fits moves behind the others every time, so they all finish', async () => {
    const never = { env: { STUB_HANG: 'Features/D1' } };
    const night1 = await go(['--max-minutes', '0.03', '--max-batch-minutes', '10', '--min-batch-minutes', '0.029'], never); // no time left after D1
    assert.deepEqual(night1.batches.map((b) => [b.key, b.status]), [['Features/D1/U', 'discarded']]);
    assert.equal(night1.exitCode, 1);
    const night2 = await go(['--max-minutes', '0.1', '--max-batch-minutes', '10', '--min-batch-minutes', '0.001'], never);
    assert.deepEqual(night2.batches.map((b) => [b.key, b.status]), [
      ['Features/D2/U', 'finished'], ['Features/D3/U', 'finished'], ['Loose.cs', 'finished'], ['Features/D1/U', 'discarded'],
    ]);
    assert.equal(night2.exitCode, 0);
    assert.deepEqual(cutOff(), ['Features/D1/U']);
  });

  it('has no cap when the time it frees is too short for another batch', async () => {
    const r = await go(['--max-minutes', '0.1', '--max-batch-minutes', '0.01', '--min-batch-minutes', '0.095'], { env: { STUB_DELAY_MS: '1200' } });
    assert.deepEqual(r.batches.map((b) => [b.key, b.status]), [['Features/D1/U', 'finished']]);
    assert.equal(r.exitCode, 0);
  });

  it('a damaged cut-off list or an unknown key in it changes nothing', async () => {
    for (const text of ['{ not json', '{}', '["Features/Gone/U", 3]']) {
      await go(['--reset']);
      writeFileSync(cutOffFile(), text);
      const r = await go([]);
      assert.deepEqual(r.batches.map((b) => [b.key, b.status]), [
        ['Features/D1/U', 'finished'], ['Features/D2/U', 'finished'], ['Features/D3/U', 'finished'], ['Loose.cs', 'finished'],
      ]);
    }
  });

  it('SIGTERM after a batch-budget discard still exits 143 and stays the reported reason', async () => {
    const controller = new AbortController();
    const running = go(['--max-minutes', '1', '--max-batch-minutes', '0.05', '--min-batch-minutes', '0.001'], {
      signal: controller.signal,
      env: { STUB_HANG: 'Features/D' },
      log: (l) => {
        if (l.includes('cut off by its cap')) controller.abort();
      },
    });
    const r = await running;
    assert.equal(r.exitCode, 143);
    assert.equal(r.discarded, 'sigterm');
    assert.equal(r.batches[0].reason, 'batch-budget');
    const json = JSON.parse(readFileSync(join(tree.root, 'reports/batch-run.json'), 'utf8'));
    assert.equal(json.exitCode, 143);
    assert.equal(json.discarded, 'sigterm');
  });
});

describe('an over-cap folder converges over nights', () => {
  const big = () => {
    for (const f of ['buddy/Features/D1/U/A.cs', 'buddy/Features/D2/U/B.cs', 'buddy/Features/D3/U/C.cs', 'buddy/Loose.cs']) rmSync(join(tree.root, f));
    for (const f of ['A1', 'A2', 'B1', 'B2']) tree.write(`buddy/Features/Big/U/${f}.cs`, `class ${f} {}`);
    tree.write('buddy.IntegrationTests/Features/Big/U/T.cs', fact('Features.Big.U'));
  };
  const flags = ['--max-files', '2', '--rerun-changed', '--min-batch-minutes', '0.001'];
  const tested = () => calls().map((c) => c.patterns.toSorted().join(','));

  it('finishes the first chunk, is cut off in the second, and finishes it the next night', async () => {
    big();
    const night1 = await go([...flags, '--max-minutes', '0.05', '--max-batch-minutes', '10'], { env: { STUB_HANG: 'Features/Big/U/B' } });
    assert.equal(night1.exitCode, 0);
    assert.deepEqual(night1.batches.map((b) => [b.key, b.status, b.reason]), [
      ['Features/Big/U [1/2]', 'finished', ''],
      ['Features/Big/U [2/2]', 'discarded', 'deadline'],
    ]);
    assert.deepEqual(progressOf().toSorted(), ['Features/Big/U/A1.cs', 'Features/Big/U/A2.cs']);
    rmSync(log);
    const night2 = await go(flags);
    assert.equal(night2.exitCode, 0);
    assert.deepEqual(tested(), ['Features/Big/U/B1.cs,Features/Big/U/B2.cs']);
    assert.deepEqual(progressOf().toSorted(), ['Features/Big/U/A1.cs', 'Features/Big/U/A2.cs', 'Features/Big/U/B1.cs', 'Features/Big/U/B2.cs']);
    rmSync(log);
    const night3 = await go(flags);
    assert.equal(night3.exitCode, 0);
    assert.equal(calls().length, 0);
  });

  it('a chunk with only some files due keeps its key', async () => {
    big();
    await go(flags);
    tree.write('buddy/Features/Big/U/B1.cs', 'class B1 { int x; }');
    rmSync(log);
    const r = await go(flags);
    assert.deepEqual(r.batches.map((b) => [b.key, b.files]), [['Features/Big/U [2/2]', 1]]);
    assert.deepEqual(tested(), ['Features/Big/U/B1.cs']);
  });
});

describe('shared infrastructure health (--infra)', () => {
  const infraFile = () => {
    const f = join(tree.root, 'infra.env');
    writeFileSync(f, 'BUDDY_TEST_INFRA_KEYCLOAK=http://127.0.0.1:1\n');
    return f;
  };
  // passes its first `ok` calls, then fails; counts calls in a file
  const countingCheck = (ok) => {
    const counter = join(tree.root, 'check.count');
    return `n=$(cat '${counter}' 2>/dev/null || echo 0); n=$((n+1)); echo $n > '${counter}'; [ $n -le ${ok} ]`;
  };

  it('starts fresh containers before every batch but the first', async () => {
    const ups = join(tree.root, 'ups');
    const r = await go(['--infra', infraFile()], { env: { BATCH_INFRA_CHECK: 'true', BATCH_INFRA_UP: `echo up >> '${ups}'` } });
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 4);
    assert.equal(readFileSync(ups, 'utf8').trim().split('\n').length, 3);
  });

  it('a check that always passes changes nothing', async () => {
    const r = await go(['--infra', infraFile()], { env: { BATCH_INFRA_CHECK: 'true', BATCH_INFRA_UP: 'true' } });
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 4);
    assert.equal(progressOf().length, 4);
  });

  it('a check that fails after a run discards that batch, records nothing for it, stops the shard and exits 1', async () => {
    // checks: before the instrumented check (1), before batch 1 (2), after batch 1 (3), before batch 2 (4), after batch 2 (5 fails)
    const r = await go(['--infra', infraFile()], { env: { BATCH_INFRA_CHECK: countingCheck(4), BATCH_INFRA_UP: 'true' } });
    assert.equal(r.exitCode, 1);
    assert.equal(calls().length, 2);
    assert.equal(progressOf().length, 1);
    assert.equal(Object.keys(results()).length, 1);
    assert.equal(r.batches.length, 2);
    assert.equal(r.batches[1].status, 'failed');
    assert.match(r.batches[1].reason, /shared infrastructure unhealthy after the run/);
  });

  it('a failed check before a batch restarts the infrastructure once and then runs the batch', async () => {
    const flag = join(tree.root, 'healthy');
    const r = await go(['--infra', infraFile()], { env: { BATCH_INFRA_CHECK: `test -f '${flag}'`, BATCH_INFRA_UP: `touch '${flag}'` } });
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 4);
  });

  it('stops the shard with exit 1 and records nothing when the restart does not help', async () => {
    const r = await go(['--infra', infraFile()], { env: { BATCH_INFRA_CHECK: 'false', BATCH_INFRA_UP: 'true' } });
    assert.equal(r.exitCode, 1);
    assert.equal(calls().length, 0);
    assert.equal(existsSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress')) ? progressOf().filter(Boolean).length : 0, 0);
  });

  it('is not run without --infra', async () => {
    const r = await go([], { env: { BATCH_INFRA_CHECK: 'false' } });
    assert.equal(r.exitCode, 0);
    assert.equal(calls().length, 4);
  });
});

describe('SIGTERM (a cancelled run)', () => {
  it('kills the whole process tree, even one that ignores SIGTERM, discards the batch and keeps finished ones; the next run continues', async () => {
    const controller = new AbortController();
    const running = go([], { signal: controller.signal, env: { STUB_HANG: 'Features/D2', STUB_STUBBORN: '1' } });
    await until(() => existsSync(pids) && readFileSync(pids, 'utf8').includes(' '));
    const [stub, child] = readFileSync(pids, 'utf8').split(' ').map(Number);
    assert.ok(alive(stub) && alive(child));
    controller.abort();
    const r = await running;
    assert.equal(r.exitCode, 143);
    assert.equal(alive(stub), false);
    assert.equal(alive(child), false);
    assert.deepEqual(progressOf(), ['Features/D1/U/A.cs']); // D2 discarded, D3 never started
    assert.ok(!('Features/D2/U/B.cs' in results()));
    rmSync(log);
    const next = await go([]);
    assert.equal(next.exitCode, 0);
    assert.deepEqual(calls().map((c) => c.patterns[0]).toSorted(), ['Features/D2/U/B.cs', 'Features/D3/U/C.cs', 'Loose.cs']);
  });
});

describe('instrumented-assembly check', () => {
  const infraFile = () => {
    const f = join(tree.root, 'infra.env');
    writeFileSync(f, 'BUDDY_TEST_INFRA_KEYCLOAK=http://127.0.0.1:1\n');
    return f;
  };
  const marker = () => join(tree.root, 'check.calls');
  const recording = (body = 'true') => `echo "$PWD|\${INFRA_ENV_FILE-unset}|\${STRYKER_SKIP_INSTRUMENTED_CHECK-unset}" >> '${marker()}'; ${body}`;
  const checkCalls = () => (existsSync(marker()) ? readFileSync(marker(), 'utf8').trim().split('\n') : []);
  const noFile = (name) => !existsSync(join(tree.root, 'buddy.IntegrationTests', name));

  it('runs once, before the first Stryker run, in the test project, and the child runs get the skip variable', async () => {
    const r = await go([], { env: { BATCH_INSTRUMENTED_CHECK: recording() } });
    assert.equal(r.exitCode, 0);
    assert.equal(checkCalls().length, 1);
    assert.equal(calls().length, 4);
    assert.ok(calls().every((c) => c.skipCheck === '1'));
    assert.equal(checkCalls()[0].split('|')[0], join(tree.root, 'buddy.IntegrationTests'));
    assert.equal(checkCalls()[0].split('|')[2], 'unset', 'the check itself is not told to skip');
  });

  it('with --infra it runs on the caller\'s containers (INFRA_ENV_FILE)', async () => {
    const file = infraFile();
    const r = await go(['--infra', file], { env: { BATCH_INFRA_CHECK: 'true', BATCH_INFRA_UP: 'true', BATCH_INSTRUMENTED_CHECK: recording() } });
    assert.equal(r.exitCode, 0);
    assert.equal(checkCalls()[0].split('|')[1], file);
  });

  it('a failing check exits 1, starts no batch and writes no progress, results or report', async () => {
    const r = await go([], { env: { BATCH_INSTRUMENTED_CHECK: recording('exit 1') } });
    assert.equal(r.exitCode, 1);
    assert.equal(calls().length, 0);
    assert.ok(noFile('.backend-mutation-progress'));
    assert.ok(noFile('backend-mutation-results.json'));
    assert.ok(!existsSync(join(tree.root, 'reports', 'batch-run.json')));
    assert.equal(r.batches.length, 0);
  });

  it('a failing check leaves existing progress and results as they were', async () => {
    await go([]);
    const before = [readFileSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress'), 'utf8'), readFileSync(join(tree.root, 'buddy.IntegrationTests/backend-mutation-results.json'), 'utf8')];
    tree.write('buddy/Features/D1/U/A.cs', 'class A { int changed; }');
    const n = calls().length;
    const r = await go(['--rerun-changed'], { env: { BATCH_INSTRUMENTED_CHECK: 'exit 3' } });
    assert.equal(r.exitCode, 1);
    assert.equal(calls().length, n);
    assert.deepEqual([readFileSync(join(tree.root, 'buddy.IntegrationTests/.backend-mutation-progress'), 'utf8'), readFileSync(join(tree.root, 'buddy.IntegrationTests/backend-mutation-results.json'), 'utf8')], before);
  });

  it('is not run when there is nothing to test, nor in --dry-run, --status, --stale, --untested or --reset', async () => {
    await go([]);
    for (const mode of [[], ['--rerun-changed'], ['--dry-run'], ['--status'], ['--stale'], ['--untested'], ['--reset']]) {
      await go(mode, { env: { BATCH_INSTRUMENTED_CHECK: recording('exit 1') } });
    }
    assert.equal(checkCalls().length, 0);
  });

  it('is skipped when the caller already ran it (the nightly shards)', async () => {
    const r = await go([], { env: { STRYKER_SKIP_INSTRUMENTED_CHECK: '1', BATCH_INSTRUMENTED_CHECK: recording('exit 1') } });
    assert.equal(r.exitCode, 0);
    assert.equal(checkCalls().length, 0);
    assert.equal(calls().length, 4);
  });

  it('SIGTERM during the check stops it at once, exits 143 and writes nothing', async () => {
    const controller = new AbortController();
    const running = go([], { signal: controller.signal, env: { BATCH_INSTRUMENTED_CHECK: `echo $$ >> '${marker()}'; sleep 300; true` } });
    await until(() => checkCalls().length === 1);
    const pid = Number(checkCalls()[0]);
    assert.ok(alive(pid));
    controller.abort();
    const r = await running;
    assert.equal(r.exitCode, 143);
    assert.equal(alive(pid), false);
    assert.equal(calls().length, 0);
    assert.ok(noFile('.backend-mutation-progress'));
  });

  it('is not charged to --max-minutes: the budget starts after the check', async () => {
    // budget 3.6 s, a batch needs 3 s left; the check takes 2 s. Charged, 1.6 s would be left and nothing would run.
    const r = await go(['--max-minutes', '0.06', '--min-batch-minutes', '0.05'], { env: { BATCH_INSTRUMENTED_CHECK: 'sleep 2' } });
    assert.equal(r.exitCode, 0);
    assert.ok(calls().length > 0, 'batches started');
  });
});
