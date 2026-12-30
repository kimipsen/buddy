import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSlice, mergeSlices, parseTested, sliceIsStale } from './mutation-merge.mjs';

const SCRIPT = fileURLToPath(new URL('./mutation-merge.mjs', import.meta.url));

const entry = (tag) => ({ mutants: [{ id: tag, status: 'Killed' }], source: tag });

function baseReport() {
  return {
    config: { x: 1 },
    files: { 'a.ts': entry('A-old'), 'b.ts': entry('B-old'), 'c.ts': entry('C-old') },
  };
}

const BASE_PROGRESS = 'a.ts old1\nb.ts old2\nlegacy.ts\nc.ts old3\n';
const BASE_PRINTS = { 'a.ts': 'old1', 'b.ts': 'old2', 'c.ts': 'old3' };

function sliceOf(shard, shards, files, baseRunId = '10') {
  return { version: 1, shard, shards, baseRunId, files };
}
const fileOf = (fingerprint, results) => ({ fingerprint, results });

function merge(slices, options = {}) {
  return mergeSlices({
    report: baseReport(),
    progressText: BASE_PROGRESS,
    fingerprints: BASE_PRINTS,
    slices: slices.map((slice, i) => ({ source: `slice${i}`, slice })),
    shards: 3,
    progressRunId: '10',
    currentRunId: '20',
    ...options,
  });
}

test('export keeps only the tested files, even when the job report holds old copies', () => {
  const report = {
    files: { 'a.ts': entry('A-new'), 'b.ts': entry('B-old'), 'c.ts': entry('C-old') },
  };
  const slice = buildSlice({
    tested: parseTested('a.ts f1\n'),
    report,
    shard: 1,
    shards: 3,
    baseRunId: 10,
  });
  assert.deepEqual(Object.keys(slice.files), ['a.ts']);
  assert.equal(slice.version, 1);
  assert.equal(slice.baseRunId, '10');
  assert.equal(typeof slice.baseRunId, 'string');
});

test('export writes baseRunId as an empty string when none is given', () => {
  const slice = buildSlice({ tested: new Map(), report: null, shard: 1, shards: 1 });
  assert.equal(slice.baseRunId, '');
  assert.deepEqual(slice.files, {});
});

test('a tested file without a report entry exports null results', () => {
  const slice = buildSlice({
    tested: parseTested('a.ts f1'),
    report: { files: {} },
    shard: 1,
    shards: 1,
  });
  assert.equal(slice.files['a.ts'].results, null);
});

test('old result next to a new one: both orders give the same output', () => {
  // Each job's whole report still holds the old copy of the other job's file.
  const s1 = buildSlice({
    tested: parseTested('a.ts n1'),
    report: { files: { 'a.ts': entry('A-new'), 'b.ts': entry('B-old') } },
    shard: 1,
    shards: 3,
    baseRunId: '10',
  });
  const s2 = buildSlice({
    tested: parseTested('b.ts n2'),
    report: { files: { 'a.ts': entry('A-old'), 'b.ts': entry('B-new') } },
    shard: 2,
    shards: 3,
    baseRunId: '10',
  });
  const forward = merge([s1, s2]);
  const backward = merge([s2, s1]);
  assert.equal(forward.reportText, backward.reportText);
  assert.equal(forward.progressText, backward.progressText);
  const report = JSON.parse(forward.reportText);
  assert.equal(report.files['a.ts'].source, 'A-new');
  assert.equal(report.files['b.ts'].source, 'B-new');
  assert.equal(report.files['c.ts'].source, 'C-old');
});

test('a missing job leaves its files at their base results and reports it', () => {
  const result = merge([
    sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }),
    sliceOf(3, 3, { 'c.ts': fileOf('n3', entry('C-new')) }),
  ]);
  const report = JSON.parse(result.reportText);
  assert.equal(report.files['b.ts'].source, 'B-old');
  assert.match(result.progressText, /^b\.ts old2$/m);
  assert.match(result.summary, /Missing: 2\./);
  assert.ok(result.warnings.some((w) => /shard\(s\): 2\./.test(w)));
});

test('the summary lists every shard that uploaded nothing', () => {
  const result = merge([sliceOf(1, 5, { 'a.ts': fileOf('n1', entry('A-new')) })], { shards: 5 });
  assert.match(result.summary, /Missing: 2, 3, 4, 5\./);
});

test('an unreadable or wrong-version slice is ignored with a warning', () => {
  const result = merge([
    {
      version: 2,
      shard: 1,
      shards: 3,
      baseRunId: '10',
      files: { 'a.ts': fileOf('x', entry('bad')) },
    },
    'not an object',
    sliceOf(2, 3, { 'b.ts': fileOf('n2', entry('B-new')) }),
  ]);
  const report = JSON.parse(result.reportText);
  assert.equal(report.files['a.ts'].source, 'A-old');
  assert.equal(report.files['b.ts'].source, 'B-new');
  assert.equal(result.warnings.filter((w) => /Ignoring mutation slice/.test(w)).length, 2);
});

test('slices made for another shard count are ignored', () => {
  const result = merge([sliceOf(1, 4, { 'a.ts': fileOf('n1', entry('A-new')) })]);
  assert.equal(result.changed, false);
  assert.ok(result.warnings.some((w) => /expected 3/.test(w)));
});

test('a tested file without results deletes the old entry', () => {
  const result = merge([sliceOf(1, 3, { 'a.ts': fileOf('n1', null) })]);
  const report = JSON.parse(result.reportText);
  assert.ok(!('a.ts' in report.files));
  assert.match(result.progressText, /^a\.ts n1$/m);
});

test('a file claimed twice goes to the lowest shard, with a warning', () => {
  const s2 = sliceOf(2, 3, { 'a.ts': fileOf('two', entry('A-two')) });
  const s1 = sliceOf(1, 3, { 'a.ts': fileOf('one', entry('A-one')) });
  const result = merge([s2, s1]);
  assert.equal(JSON.parse(result.reportText).files['a.ts'].source, 'A-one');
  assert.match(result.progressText, /^a\.ts one$/m);
  assert.ok(result.warnings.some((w) => /shards 1 and 2/.test(w)));
});

test('progress: replace in place, append new, keep legacy and untouched lines', () => {
  const result = merge([
    sliceOf(1, 3, { 'b.ts': fileOf('n2', entry('B-new')), 'd.ts': fileOf('n4', entry('D-new')) }),
  ]);
  assert.equal(result.progressText, 'a.ts old1\nb.ts n2\nlegacy.ts\nc.ts old3\nd.ts n4\n');
  assert.deepEqual(JSON.parse(result.fingerprintsText), {
    'a.ts': 'old1',
    'b.ts': 'n2',
    'c.ts': 'old3',
    'd.ts': 'n4',
  });
  assert.ok(result.fingerprintsText.endsWith('\n'));
});

test('merging the same slices twice is byte-identical', () => {
  const slices = [
    sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')), 'd.ts': fileOf('n4', null) }),
  ];
  const once = merge(slices);
  const twice = mergeSlices({
    report: JSON.parse(once.reportText),
    progressText: once.progressText,
    fingerprints: JSON.parse(once.fingerprintsText),
    slices: slices.map((slice) => ({ source: 's', slice })),
    shards: 3,
    progressRunId: '20',
    currentRunId: '20',
  });
  assert.equal(twice.reportText, once.reportText);
  assert.equal(twice.progressText, once.progressText);
  assert.equal(twice.fingerprintsText, once.fingerprintsText);
});

test('no slices, or only empty slices, change nothing', () => {
  assert.equal(merge([]).changed, false);
  const empty = merge([sliceOf(1, 3, {}), sliceOf(2, 3, {}), sliceOf(3, 3, {})]);
  assert.equal(empty.changed, false);
  assert.equal(empty.staleOnly, false);
});

test('sliceIsStale table', () => {
  const stale = (baseRunId, progressRunId, currentRunId) =>
    sliceIsStale({ baseRunId, progressRunId, currentRunId });
  assert.equal(stale('10', '10', '20'), false); // normal night
  assert.equal(stale('', '', '20'), false); // first run ever
  assert.equal(stale('5', '20', '20'), false); // re-run within the night
  assert.equal(stale('10', '30', '20'), true); // newer progress, not this run's
  assert.equal(stale('', '30', '20'), true); // fails safe
  assert.equal(stale(' 10 ', '10\n', ' 20'), false); // whitespace ignored
  assert.equal(stale(10, 10, 20), false); // numbers
  assert.equal(stale('5', '', ''), true); // an empty current id never matches
});

test('a stale slice is skipped, the fresh one applied, and the warning names it', () => {
  const fresh = sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }, '10');
  const stale = sliceOf(2, 3, { 'b.ts': fileOf('n2', entry('B-new')) }, '5');
  const result = merge([fresh, stale], { progressRunId: '10' });
  const report = JSON.parse(result.reportText);
  assert.equal(report.files['a.ts'].source, 'A-new');
  assert.equal(report.files['b.ts'].source, 'B-old');
  assert.equal(result.staleOnly, false);
  const warning = result.warnings.find((w) => /stale/.test(w));
  assert.match(warning, /shard 2/);
  assert.match(warning, /"5"/);
  assert.match(warning, /"10"/);
});

test('all slices stale: nothing changes and stale_only is set', () => {
  const result = merge([sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }, '5')], {
    progressRunId: '30',
  });
  assert.equal(result.changed, false);
  assert.equal(result.staleOnly, true);
});

test('two re-runs in sequence: the save gate is what stops the old slices winning', () => {
  // Night X (run 20) saved progress 20, night Y (run 30) saved 30. Re-running X's
  // merge restores P = 30. X's slices were made from progress 10.
  const xSlices = [sliceOf(1, 3, { 'a.ts': fileOf('x1', entry('A-x')) }, '10')];
  const first = merge(xSlices, { progressRunId: '30', currentRunId: '20' });
  assert.equal(first.staleOnly, true);
  assert.equal(first.changed, false);

  // With the gate, the save step does not run, so a second re-run restores 30 again.
  const gated = merge(xSlices, {
    progressRunId: first.staleOnly ? '30' : '20',
    currentRunId: '20',
  });
  assert.equal(gated.staleOnly, true);

  // Without the gate the first re-run would have saved the restored progress under run 20.
  const ungated = merge(xSlices, { progressRunId: '20', currentRunId: '20' });
  assert.equal(ungated.staleOnly, false);
  assert.equal(JSON.parse(ungated.reportText).files['a.ts'].source, 'A-x');
});

// --- CLI ---------------------------------------------------------------

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-merge-'));
  writeFileSync(join(dir, 'report.json'), JSON.stringify(baseReport(), null, 2));
  writeFileSync(join(dir, 'progress'), BASE_PROGRESS);
  writeFileSync(join(dir, 'prints.json'), JSON.stringify(BASE_PRINTS, null, 2) + '\n');
  return dir;
}

function cli(args, env = {}) {
  const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, ...rest } = process.env;
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...rest, ...env },
  });
}

function mergeArgs(dir, extra = []) {
  return [
    'merge',
    '--report',
    join(dir, 'report.json'),
    '--progress',
    join(dir, 'progress'),
    '--fingerprints',
    join(dir, 'prints.json'),
    '--shards',
    '3',
    '--progress-run-id',
    '10',
    '--current-run-id',
    '20',
    '--slices',
    join(dir, 'slices'),
    ...extra,
  ];
}

function writeSlice(dir, name, slice) {
  mkdirSync(join(dir, 'slices', name), { recursive: true });
  writeFileSync(join(dir, 'slices', name, 'mutation-shard.json'), JSON.stringify(slice));
}

const snapshot = (dir) =>
  ['report.json', 'progress', 'prints.json'].map((f) => readFileSync(join(dir, f), 'utf8'));

test('CLI export writes a slice with only the tested files', () => {
  const dir = project();
  try {
    writeFileSync(join(dir, 'tested'), 'a.ts n1\n');
    const result = cli([
      'export',
      '--tested',
      join(dir, 'tested'),
      '--report',
      join(dir, 'report.json'),
      '--shard',
      '1',
      '--shards',
      '3',
      '--base-run-id',
      '',
      '--out',
      join(dir, 'out', 'mutation-shard.json'),
    ]);
    assert.equal(result.status, 0, result.stderr);
    const slice = JSON.parse(readFileSync(join(dir, 'out', 'mutation-shard.json'), 'utf8'));
    assert.deepEqual(Object.keys(slice.files), ['a.ts']);
    assert.equal(slice.baseRunId, '');
    assert.equal(slice.files['a.ts'].results.source, 'A-old');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI export without tested list or report gives an empty slice', () => {
  const dir = project();
  try {
    const result = cli([
      'export',
      '--tested',
      join(dir, 'nope'),
      '--report',
      join(dir, 'nope.json'),
      '--shard',
      '2',
      '--shards',
      '3',
      '--base-run-id',
      '77',
      '--out',
      join(dir, 'slice.json'),
    ]);
    assert.equal(result.status, 0, result.stderr);
    const slice = JSON.parse(readFileSync(join(dir, 'slice.json'), 'utf8'));
    assert.deepEqual(slice.files, {});
    assert.equal(slice.baseRunId, '77');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge applies slices found in per-artifact folders', () => {
  const dir = project();
  try {
    writeSlice(
      dir,
      'frontend-mutation-shard-1-3',
      sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }),
    );
    writeSlice(
      dir,
      'frontend-mutation-shard-2-3',
      sliceOf(2, 3, { 'b.ts': fileOf('n2', entry('B-new')) }),
    );
    const result = cli(mergeArgs(dir));
    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /2 of 3 slice\(s\) applied, 2 file\(s\) taken \(shard 1: 1, shard 2: 1\)/,
    );
    assert.match(result.stdout, /::warning::No mutation slice from shard\(s\): 3\./);
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
    assert.equal(report.files['a.ts'].source, 'A-new');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge with a missing or empty slices directory leaves the files byte-identical', () => {
  const dir = project();
  try {
    const before = snapshot(dir);
    const out = join(dir, 'gh-output');
    const missing = cli(mergeArgs(dir), { GITHUB_OUTPUT: out });
    assert.equal(missing.status, 0, missing.stderr);
    mkdirSync(join(dir, 'slices'));
    const empty = cli(mergeArgs(dir), { GITHUB_OUTPUT: out });
    assert.equal(empty.status, 0, empty.stderr);
    assert.deepEqual(snapshot(dir), before);
    assert.equal(readFileSync(out, 'utf8'), 'stale_only=false\nstale_only=false\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge writes stale_only and the step summary line when all slices are stale', () => {
  const dir = project();
  try {
    writeSlice(dir, 's1', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }, '5'));
    writeSlice(dir, 's2', sliceOf(2, 3, { 'b.ts': fileOf('n2', entry('B-new')) }, '6'));
    const before = snapshot(dir);
    const out = join(dir, 'gh-output');
    const summary = join(dir, 'gh-summary');
    const result = cli(mergeArgs(dir), { GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(snapshot(dir), before);
    assert.equal(readFileSync(out, 'utf8'), 'stale_only=true\n');
    assert.match(readFileSync(summary, 'utf8'), /all slices skipped as stale/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge writes stale_only=false for a mix and for all fresh slices', () => {
  for (const staleBase of ['5', '10']) {
    const dir = project();
    try {
      writeSlice(dir, 's1', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }, '10'));
      writeSlice(dir, 's2', sliceOf(2, 3, { 'b.ts': fileOf('n2', entry('B-new')) }, staleBase));
      const out = join(dir, 'gh-output');
      const summary = join(dir, 'gh-summary');
      const result = cli(mergeArgs(dir), { GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: summary });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(out, 'utf8'), 'stale_only=false\n');
      assert.ok(!existsSync(summary));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('CLI merge without GITHUB_OUTPUT writes nothing extra and exits 0', () => {
  const dir = project();
  try {
    writeSlice(dir, 's1', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }));
    const result = cli(mergeArgs(dir));
    assert.equal(result.status, 0, result.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge treats a missing or empty fingerprints file as {}', () => {
  for (const content of [null, '']) {
    const dir = project();
    try {
      if (content === null) rmSync(join(dir, 'prints.json'));
      else writeFileSync(join(dir, 'prints.json'), content);
      writeSlice(dir, 's1', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }));
      const result = cli(mergeArgs(dir));
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(readFileSync(join(dir, 'prints.json'), 'utf8')), {
        'a.ts': 'n1',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('CLI merge ignores an unreadable slice file with a warning', () => {
  const dir = project();
  try {
    mkdirSync(join(dir, 'slices', 'bad'), { recursive: true });
    writeFileSync(join(dir, 'slices', 'bad', 'mutation-shard.json'), '{ nope');
    writeSlice(dir, 'good', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }));
    const result = cli(mergeArgs(dir));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /::warning::Ignoring mutation slice .*bad.*unreadable/);
    assert.equal(
      JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')).files['a.ts'].source,
      'A-new',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI merge fails before writing when the base report or progress is malformed', () => {
  for (const [file, bad] of [
    ['report.json', '{ broken'],
    ['report.json', '{"nofiles": true}'],
    ['prints.json', '{ broken'],
    ['progress', null],
  ]) {
    const dir = project();
    try {
      writeSlice(dir, 's1', sliceOf(1, 3, { 'a.ts': fileOf('n1', entry('A-new')) }));
      if (bad === null) rmSync(join(dir, file));
      else writeFileSync(join(dir, file), bad);
      const others = ['report.json', 'progress', 'prints.json'].filter((f) => f !== file);
      const before = others.map((f) => readFileSync(join(dir, f), 'utf8'));
      const result = cli(mergeArgs(dir));
      assert.notEqual(result.status, 0, `${file}: ${bad}`);
      assert.deepEqual(
        others.map((f) => readFileSync(join(dir, f), 'utf8')),
        before,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('CLI rejects unknown commands and arguments', () => {
  assert.notEqual(cli(['bogus']).status, 0);
  assert.notEqual(cli(['merge', '--nope', 'x']).status, 0);
  assert.notEqual(cli(['export', '--shard', '4', '--shards', '3']).status, 0);
});
