// Runs the real mutation-batch.sh in a temp project with a fake Stryker, to test
// its --shard/--shards mode and that nothing changes without it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const FAKE_STRYKER = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const mutate = args[args.indexOf('--mutate') + 1].split(',');
fs.appendFileSync('calls.log', mutate.join(',') + '\\n');
const n = fs.readFileSync('calls.log', 'utf8').trim().split('\\n').length;
const path = 'reports/stryker-incremental.json';
fs.mkdirSync('reports', { recursive: true });
const report = fs.existsSync(path)
  ? JSON.parse(fs.readFileSync(path, 'utf8'))
  : { schemaVersion: '2', files: {} };
const exit = Number(process.env.FAKE_EXIT ?? 0);
const failOn = Number(process.env.FAKE_FAIL_ON_CALL ?? n);
if (exit !== 0 && failOn === n) {
  report.files['src/app/partial.ts'] = { mutants: [] };
  fs.writeFileSync(path, JSON.stringify(report));
  process.exit(exit);
}
for (const f of mutate) report.files[f] = { mutants: [{ status: 'Killed' }] };
fs.writeFileSync(path, JSON.stringify(report));
`;

const NAMES = ['a', 'b', 'c', 'd', 'e', 'f'];
const FILES = [...NAMES.map((n) => `src/app/${n}.ts`), 'src/app/nospec.ts'];

/** A project with 7 files (6 with a colocated spec); `withBaseline` adds one adopted and one skipped file. */
function createProject({ withBaseline = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-batch-'));
  roots.push(dir);
  mkdirSync(join(dir, 'scripts'));
  for (const f of [
    'mutation-batch.sh',
    'mutation-slim-report.mjs',
    'mutation-shards.mjs',
    'mutation-merge.mjs',
  ]) {
    cpSync(join(here, f), join(dir, 'scripts', f));
  }
  writeFileSync(
    join(dir, 'stryker.conf.json'),
    JSON.stringify({ mutate: ['src/app/**/*.ts', '!src/app/**/*.spec.ts'] }),
  );
  mkdirSync(join(dir, 'src/app'), { recursive: true });
  NAMES.forEach((n, i) => {
    writeFileSync(
      join(dir, `src/app/${n}.ts`),
      `export const ${n} = '${'x'.repeat(10 + i * 37)}';\n`,
    );
    writeFileSync(join(dir, `src/app/${n}.spec.ts`), `// spec ${n}\n`);
  });
  writeFileSync(join(dir, 'src/app/nospec.ts'), `export const nospec = '${'y'.repeat(300)}';\n`);
  mkdirSync(join(dir, 'node_modules/.bin'), { recursive: true });
  writeFileSync(join(dir, 'node_modules/.bin/stryker'), FAKE_STRYKER);
  chmodSync(join(dir, 'node_modules/.bin/stryker'), 0o755);
  mkdirSync(join(dir, 'bin'));
  writeFileSync(
    join(dir, 'bin/npx'),
    '#!/bin/sh\nshift\nexec "$PWD/node_modules/.bin/stryker" "$@"\n',
  );
  chmodSync(join(dir, 'bin/npx'), 0o755);

  if (withBaseline) {
    // a is adopted from the baseline, b is skipped as clean and unchanged.
    mkdirSync(join(dir, 'reports'), { recursive: true });
    const recorded = run(dir, ['--record', 'src/app/a.ts', 'src/app/b.ts']);
    assert.equal(recorded.status, 0, recorded.err);
    rmSync(join(dir, '.mutation-batch-progress'));
    const entry = { mutants: [{ status: 'Killed' }] };
    writeFileSync(
      join(dir, 'baseline.json'),
      JSON.stringify({ schemaVersion: '2', files: { 'src/app/a.ts': entry } }),
    );
    writeFileSync(
      join(dir, 'reports/stryker-incremental.json'),
      JSON.stringify({ schemaVersion: '2', files: { 'src/app/b.ts': entry } }),
    );
  }
  return dir;
}

function copyProject(dir) {
  const copy = mkdtempSync(join(tmpdir(), 'mutation-batch-'));
  roots.push(copy);
  cpSync(dir, copy, { recursive: true });
  return copy;
}

function run(dir, args, env = {}) {
  const result = spawnSync('bash', ['scripts/mutation-batch.sh', ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${join(dir, 'bin')}:${process.env.PATH}`, ...env },
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const read = (dir, f) => readFileSync(join(dir, f), 'utf8');
const lines = (dir, f) =>
  existsSync(join(dir, f)) ? read(dir, f).split('\n').filter(Boolean) : [];
const calls = (dir) => lines(dir, 'calls.log').flatMap((l) => l.split(','));
const tested = (dir) => lines(dir, '.mutation-batch-tested').map((l) => l.split(' ')[0]);
const status = (dir) =>
  Object.fromEntries(
    read(dir, '.mutation-batch-status')
      .trim()
      .split(' ')
      .map((kv) => kv.split('=')),
  );
const BASE = ['--batch-size', '2', '--max-minutes', '30'];

function runShards(base, count, args = BASE) {
  return Array.from({ length: count }, (_, i) => {
    const dir = copyProject(base);
    const result = run(dir, [...args, '--shard', String(i + 1), '--shards', String(count)]);
    assert.equal(result.status, 0, result.out + result.err);
    return { dir, ...result };
  });
}

describe('mutation-batch.sh --shard', () => {
  it('tests every file in exactly one of three jobs and lists what each job ran', () => {
    const jobs = runShards(createProject(), 3);
    assert.deepEqual(jobs.flatMap((j) => calls(j.dir)).sort(), [...FILES].sort());
    for (const job of jobs) {
      assert.deepEqual(tested(job.dir).sort(), calls(job.dir).sort());
      assert.match(read(job.dir, '.mutation-batch-tested'), /^src\/app\/\w+\.ts [0-9a-f]{12}$/m);
    }
  });

  it('gives adopted and skipped files to exactly one job, and keeps them out of Stryker and the share', () => {
    const base = createProject({ withBaseline: true });
    const args = [...BASE, '--baseline', 'baseline.json'];
    const jobs = runShards(base, 3, args);
    const rest = FILES.filter((f) => !/\/[ab]\.ts$/.test(f));
    assert.deepEqual(jobs.flatMap((j) => calls(j.dir)).sort(), rest.sort());
    for (const f of ['src/app/a.ts', 'src/app/b.ts']) {
      assert.equal(jobs.filter((j) => tested(j.dir).includes(f)).length, 1, f);
    }
    let shares = 0;
    for (const job of jobs) {
      const s = status(job.dir);
      shares += Number(s.share);
      assert.equal(s.stopped, 'done');
      assert.equal(Number(s.tested), calls(job.dir).length);
      assert.equal(Number(s.untested), Number(s.share) - Number(s.tested));
      assert.equal(tested(job.dir).length, Number(s.tested) + Number(s.adopted));
    }
    assert.equal(shares, rest.length);
    assert.equal(
      jobs.reduce((n, j) => n + Number(status(j.dir).adopted), 0),
      2,
    );
  });

  it('round trip: after export and merge a different job count has nothing left to test', () => {
    const base = createProject({ withBaseline: true });
    const jobs = runShards(base, 3, [...BASE, '--baseline', 'baseline.json']);
    const merged = copyProject(base);
    writeFileSync(join(merged, '.mutation-batch-progress'), '');
    jobs.forEach((job, i) => {
      const n = i + 1;
      const exported = spawnSync(
        'node',
        [
          'scripts/mutation-merge.mjs',
          'export',
          '--tested',
          '.mutation-batch-tested',
          '--report',
          'reports/stryker-incremental.json',
          '--shard',
          String(n),
          '--shards',
          '3',
          '--base-progress-id',
          '',
          '--out',
          'reports/mutation-shard.json',
        ],
        { cwd: job.dir, encoding: 'utf8' },
      );
      assert.equal(exported.status, 0, exported.stderr);
      mkdirSync(join(merged, 'slices', String(n)), { recursive: true });
      cpSync(
        join(job.dir, 'reports/mutation-shard.json'),
        join(merged, 'slices', String(n), 'mutation-shard.json'),
      );
    });
    const merge = spawnSync(
      'node',
      [
        'scripts/mutation-merge.mjs',
        'merge',
        '--report',
        'reports/stryker-incremental.json',
        '--progress',
        '.mutation-batch-progress',
        '--fingerprints',
        'reports/mutation-fingerprints.json',
        '--shards',
        '3',
        '--progress-id',
        '',
        '--current-run-id',
        '1',
        '--slices',
        'slices',
      ],
      { cwd: merged, encoding: 'utf8' },
    );
    assert.equal(merge.status, 0, merge.stdout + merge.stderr);
    assert.deepEqual(
      lines(merged, '.mutation-batch-progress')
        .map((l) => l.split(' ')[0])
        .sort(),
      [...FILES].sort(),
    );
    for (let n = 1; n <= 5; n++) {
      const dir = copyProject(merged);
      const result = run(dir, [...BASE, '--shard', String(n), '--shards', '5']);
      assert.equal(result.status, 0, result.out + result.err);
      assert.match(result.out, new RegExp(`Shard ${n}/5 has nothing to test`));
      assert.deepEqual(calls(dir), []);
    }
  });

  it('fails, instead of having nothing to test, when the files cannot be divided', () => {
    const dir = createProject();
    writeFileSync(join(dir, 'scripts/mutation-shards.mjs'), 'process.exit(1);\n');
    const result = run(dir, ['--shard', '1', '--shards', '3', '--max-minutes', '5']);
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.out, /nothing to test/);
    assert.ok(!existsSync(join(dir, 'calls.log')));
  });

  it('exits 0 and says so for a shard without files', () => {
    const dir = createProject();
    const result = run(dir, [...BASE, '--shard', '8', '--shards', '8']);
    assert.equal(result.status, 0);
    assert.match(result.out, /Shard 8\/8 has nothing to test/);
    assert.doesNotMatch(result.out, /All \d+ files have been covered/);
    assert.deepEqual(calls(dir), []);
    assert.equal(status(dir).share, '0');
    assert.equal(status(dir).stopped, 'done');
  });

  for (const code of [124, 137]) {
    it(`does not list a batch stopped by the time budget (exit ${code}) and restores the report`, () => {
      const dir = createProject({ withBaseline: true });
      const result = run(
        dir,
        [...BASE, '--baseline', 'baseline.json', '--shard', '1', '--shards', '1'],
        { FAKE_EXIT: String(code), FAKE_FAIL_ON_CALL: '2' },
      );
      assert.equal(result.status, 0, result.out + result.err);
      const stopped = lines(dir, 'calls.log')[1].split(',');
      for (const f of stopped) assert.ok(!tested(dir).includes(f), f);
      assert.ok(!read(dir, 'reports/stryker-incremental.json').includes('partial.ts'));
      const s = status(dir);
      assert.equal(s.stopped, 'budget');
      assert.equal(s.share, '5');
      assert.equal(s.tested, '2');
      assert.equal(s.untested, '3');
      assert.equal(s.adopted, '2');
      assert.equal(tested(dir).length, Number(s.tested) + Number(s.adopted));
    });
  }

  it('keeps batch 1 and leaves a usable report when Stryker fails on batch 2', () => {
    const dir = createProject({ withBaseline: true });
    const result = run(
      dir,
      [...BASE, '--baseline', 'baseline.json', '--shard', '1', '--shards', '1'],
      { FAKE_EXIT: '1', FAKE_FAIL_ON_CALL: '2' },
    );
    assert.notEqual(result.status, 0);
    const [first] = lines(dir, 'calls.log');
    const listed = tested(dir);
    for (const f of first.split(',')) assert.ok(listed.includes(f), f);
    assert.equal(listed.length, 2 + 2);
    JSON.parse(read(dir, 'reports/stryker-incremental.json'));
    const s = status(dir);
    assert.equal(s.stopped, 'failed');
    assert.equal(s.tested, '2');
    assert.equal(s.untested, String(Number(s.share) - 2));
  });

  it('works on the npx path (no --max-minutes) and runs one batch', () => {
    const dir = createProject();
    const result = run(dir, ['--batch-size', '2', '--shard', '1', '--shards', '2']);
    assert.equal(result.status, 0, result.out + result.err);
    assert.equal(calls(dir).length, 2);
    assert.match(result.out, /Re-run this script to continue/);
    assert.equal(status(dir).tested, '2');
  });

  it('a dry run shows the first batch of the real run and writes nothing', () => {
    const base = createProject({ withBaseline: true });
    const args = [
      '--batch-size',
      '2',
      '--baseline',
      'baseline.json',
      '--shard',
      '2',
      '--shards',
      '3',
    ];
    const real = copyProject(base);
    run(real, args);
    const first = lines(real, 'calls.log')[0].split(',');

    const dir = copyProject(base);
    writeFileSync(join(dir, '.mutation-batch-tested'), 'keep\n');
    writeFileSync(join(dir, '.mutation-batch-status'), 'keep\n');
    const before = ['reports/stryker-incremental.json', 'reports/mutation-fingerprints.json'].map(
      (f) => readFileSync(join(dir, f)),
    );
    const result = run(dir, ['--dry-run', ...args]);
    assert.equal(result.status, 0, result.out + result.err);
    assert.match(result.out, /Would take 1 file\(s\) from baseline.json/);
    const batch = result.out
      .split('against:')[0]
      .split('\n')
      .filter((l) => /^ {2}src\/app\/\w+\.ts$/.test(l));
    assert.deepEqual(
      batch.map((l) => l.trim()).filter((f) => first.includes(f)),
      first,
    );
    assert.equal(read(dir, '.mutation-batch-tested'), 'keep\n');
    assert.equal(read(dir, '.mutation-batch-status'), 'keep\n');
    assert.ok(readFileSync(join(dir, 'reports/stryker-incremental.json')).equals(before[0]));
    assert.ok(readFileSync(join(dir, 'reports/mutation-fingerprints.json')).equals(before[1]));
    assert.equal(existsSync(join(dir, 'calls.log')), false);
  });

  it('rejects bad shard options', () => {
    const dir = createProject();
    const cases = [
      [['--shard', '1'], /together/],
      [['--shards', '3'], /together/],
      [['--shard', '4', '--shards', '3'], /--shard must be an integer from 1 to 3/],
      [['--shard', '0', '--shards', '3'], /--shard must be/],
      [['--shard', '1', '--shards', 'x'], /--shards must be/],
      [['--shard', '1', '--shards', '3', '--reset'], /can't be combined with --reset/],
      [['--shard', '1', '--shards', '3', '--status'], /can't be combined with --status/],
      [['--shard', '1', '--shards', '3', '--stale'], /can't be combined with --stale/],
      [['--shard', '1', '--shards', '3', '--untested'], /can't be combined with --untested/],
      [
        ['--shard', '1', '--shards', '3', '--record', 'src/app/a.ts'],
        /can't be combined with --record/,
      ],
    ];
    for (const [args, message] of cases) {
      const result = run(dir, args);
      assert.equal(result.status, 1, args.join(' '));
      assert.match(result.err, message);
    }
  });
});

describe('mutation-batch.sh without --shard', () => {
  it('prints what it always did and writes no shard files', () => {
    const dir = createProject();
    const dry = run(dir, ['--dry-run', '--batch-size', '2']);
    assert.equal(
      dry.out,
      'Would run batch (1-2 of 7):\n  src/app/a.ts\n  src/app/b.ts\nagainst:\n  src/app/a.spec.ts\n  src/app/b.spec.ts\n',
    );
    const real = run(dir, ['--batch-size', '2']);
    assert.equal(real.status, 0, real.err);
    assert.equal(
      real.out,
      'Running batch 1-2 of 7 (concurrency=1):\n  src/app/a.ts\n  src/app/b.ts\nagainst 2 spec(s): src/app/a.spec.ts src/app/b.spec.ts\n' +
        'Done: 2/7 files covered.\nRe-run this script to continue.\n' +
        'Shortened 0 status reason(s) in reports/stryker-incremental.json to 1000 characters.\n',
    );
    assert.equal(existsSync(join(dir, '.mutation-batch-tested')), false);
    assert.equal(existsSync(join(dir, '.mutation-batch-status')), false);
  });
});
