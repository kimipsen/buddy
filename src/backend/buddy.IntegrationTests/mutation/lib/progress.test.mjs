import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { classifyFiles, parseProgress, pruneProgress, readProgress, recordBatch, serializeProgress, writeProgress } from './progress.mjs';
import { dropMissing, emptyCounts, mergeResults, reduceReport } from './results.mjs';

const dirs = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'progress-test-'));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const f = (path, fingerprint) => ({ path, fingerprint });
const A = 'Features/Guardians/CreateChild/CreateChild.Validator.cs';
const B = 'Features/Guardians/CreateChild/CreateChild.Handler.cs';
const C = 'Features/Guardians/CreateChild/CreateChild.Endpoint.cs';
const D = 'Features/Guardians/CreateChild/CreateChild.Command.cs';

describe('progress file', () => {
  test('round-trips and sorts by path', () => {
    const map = new Map([['b.cs', 'bbb'], ['a.cs', 'aaa']]);
    assert.equal(serializeProgress(map), 'a.cs aaa\nb.cs bbb\n');
    assert.deepEqual([...parseProgress(serializeProgress(map))], [['a.cs', 'aaa'], ['b.cs', 'bbb']]);
  });

  test('ignores blank and malformed lines, a later line wins, paths may contain spaces', () => {
    const map = parseProgress('\nonlyonetoken\na.cs 111\na.cs 222\nwith space.cs 333\n   \n');
    assert.deepEqual([...map], [['a.cs', '222'], ['with space.cs', '333']]);
  });

  test('empty progress serialises to an empty file', () => {
    assert.equal(serializeProgress(new Map()), '');
  });

  test('a missing file reads as empty progress', () => {
    assert.equal(readProgress(join(tmp(), 'nope')).size, 0);
  });

  test('atomic write leaves the file and no temp file behind', () => {
    const dir = tmp();
    const file = join(dir, 'nested', '.backend-mutation-progress');
    writeProgress(file, new Map([['a.cs', '1']]));
    assert.equal(readFileSync(file, 'utf8'), 'a.cs 1\n');
    assert.deepEqual(readdirSync(join(dir, 'nested')), ['.backend-mutation-progress']);
  });

  test('a failed write keeps the old file and removes the temp file', () => {
    const dir = tmp();
    const file = join(dir, 'progress');
    writeProgress(file, new Map([['a.cs', '1']]));
    // a Map whose iteration throws makes serialisation fail before any rename
    const bad = { entries() { throw new Error('boom'); } };
    assert.throws(() => writeProgress(file, bad));
    assert.equal(readFileSync(file, 'utf8'), 'a.cs 1\n');
    assert.deepEqual(readdirSync(dir), ['progress']);
  });

  test('a leftover temp file from a killed run is ignored', () => {
    const dir = tmp();
    const file = join(dir, 'progress');
    writeFileSync(`${file}.123.tmp`, 'garbage');
    writeProgress(file, new Map([['a.cs', '1']]));
    assert.deepEqual([...readProgress(file)], [['a.cs', '1']]);
  });
});

describe('prune', () => {
  test('drops entries whose path is no longer a mutable file', () => {
    const progress = new Map([[A, '1'], [B, '2']]);
    assert.deepEqual([...pruneProgress(progress, [A, C])], [[A, '1']]);
  });
});

describe('recordBatch', () => {
  test('records every file of the batch and keeps the others', () => {
    const next = recordBatch(new Map([[D, 'old']]), [f(A, '1'), f(B, '2')]);
    assert.deepEqual([...next].sort(), [[A, '1'], [B, '2'], [D, 'old']].sort());
  });

  test('does not change the map it was given', () => {
    const before = new Map([[A, '1']]);
    recordBatch(before, [f(A, '2')]);
    assert.equal(before.get(A), '1');
  });

  test('re-recording a file at a new fingerprint replaces the old one', () => {
    assert.equal(recordBatch(new Map([[A, '1']]), [f(A, '2')]).get(A), '2');
  });
});

describe('classifyFiles', () => {
  const files = [f(A, '1'), f(B, '2'), f(C, '3')];

  test('everything is untested and due on a first run', () => {
    const r = classifyFiles(files, new Map());
    assert.deepEqual(r.untested, files);
    assert.deepEqual(r.due, files);
    assert.equal(r.covered.length, 0);
  });

  test('a run after full coverage with nothing changed queues nothing, with or without rerunChanged', () => {
    const progress = new Map(files.map((x) => [x.path, x.fingerprint]));
    for (const rerunChanged of [false, true]) {
      const r = classifyFiles(files, progress, { rerunChanged });
      assert.deepEqual(r.due, []);
      assert.deepEqual(r.stale, []);
      assert.deepEqual(r.untested, []);
      assert.deepEqual(r.covered, files);
    }
  });

  test('a changed file is stale; due only with rerunChanged', () => {
    const progress = new Map([[A, '1'], [B, 'old'], [C, '3']]);
    const plain = classifyFiles(files, progress);
    assert.deepEqual(plain.stale, [f(B, '2')]);
    assert.deepEqual(plain.due, []);
    assert.deepEqual(classifyFiles(files, progress, { rerunChanged: true }).due, [f(B, '2')]);
  });

  test('untested files are due without rerunChanged, stale ones with it, in file order', () => {
    const progress = new Map([[B, 'old']]);
    assert.deepEqual(classifyFiles(files, progress).due, [f(A, '1'), f(C, '3')]);
    assert.deepEqual(classifyFiles(files, progress, { rerunChanged: true }).due, files);
  });

  test('results stored at an older fingerprint make a file stale even if progress is current', () => {
    const progress = new Map([[A, '1']]);
    const results = { [A]: { fingerprint: 'older' } };
    const r = classifyFiles([f(A, '1')], progress, { results, rerunChanged: true });
    assert.deepEqual(r.stale, [f(A, '1')]);
    assert.deepEqual(r.due, [f(A, '1')]);
  });

  test('an old artifact with v1 fingerprints is discarded without error: everything is stale, nothing is covered', () => {
    const files = [f(A, 'v2-a'), f(B, 'v2-b')];
    const progress = parseProgress(`${A} v1-a\n${B} v1-b\n`);
    const results = { [A]: { fingerprint: 'v1-a' }, [B]: { fingerprint: 'v1-b' } };
    const r = classifyFiles(files, progress, { results, rerunChanged: true });
    assert.deepEqual(r.stale, files);
    assert.deepEqual(r.covered, []);
    assert.deepEqual(r.due, files);
    assert.deepEqual(classifyFiles(files, progress, { results }).due, []); // reported, not queued, without --rerun-changed
  });

  test('a file with progress but no results entry counts as covered', () => {
    assert.deepEqual(classifyFiles([f(A, '1')], new Map([[A, '1']]), { results: {} }).covered, [f(A, '1')]);
  });
});

// The edge cases of the plan, end to end through reduce -> record -> classify: a recorded file must
// not come back the next night.
describe('files with nothing to count are recorded and not queued again', () => {
  const mutant = (status, extra = {}) => ({
    id: '1', mutatorName: 'Boolean', replacement: 'false', status,
    location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } }, ...extra,
  });
  const report = {
    projectRoot: '/work/buddy',
    files: {
      '/work/buddy/Features/Zero.cs': { source: 'class Zero {}', mutants: [] },
      '/work/buddy/Features/Ignored.cs': { source: 'true;', mutants: [mutant('Ignored'), mutant('Ignored')] },
      '/work/buddy/Features/CompileError.cs': { source: 'true;', mutants: [mutant('CompileError'), mutant('CompileError')] },
      '/work/buddy/Features/Normal.cs': { source: 'true;', mutants: [mutant('Killed')] },
    },
  };
  const batch = ['Zero', 'Ignored', 'CompileError', 'Normal', 'Absent'].map((n) => f(`Features/${n}.cs`, `fp-${n}`));

  test('zero-mutant, all-Ignored, all-CompileError and absent files get an entry and are covered', () => {
    const entries = reduceReport(report, batch, '2026-12-29T00:00:00Z');
    assert.deepEqual(Object.keys(entries).sort(), batch.map((b) => b.path).sort());
    assert.deepEqual(entries['Features/Zero.cs'].counts, emptyCounts());
    assert.equal(entries['Features/Ignored.cs'].counts.ignored, 2);
    assert.equal(entries['Features/CompileError.cs'].counts.compileError, 2);
    assert.deepEqual(entries['Features/Absent.cs'].counts, emptyCounts());

    const progress = recordBatch(new Map(), batch);
    const results = mergeResults({}, entries);
    const next = classifyFiles(batch, progress, { results, rerunChanged: true });
    assert.deepEqual(next.due, []);
    assert.equal(next.covered.length, batch.length);
  });

  test('after pruning a deleted file the others stay covered and the store loses it', () => {
    const entries = reduceReport(report, batch, 't');
    const kept = batch.slice(0, 3);
    const paths = kept.map((b) => b.path);
    const progress = pruneProgress(recordBatch(new Map(), batch), paths);
    const results = dropMissing(mergeResults({}, entries), paths);
    assert.equal(progress.size, 3);
    assert.deepEqual(Object.keys(results).sort(), [...paths].sort());
    assert.deepEqual(classifyFiles(kept, progress, { results, rerunChanged: true }).due, []);
  });

  test('progress is recorded to disk and read back as covered', () => {
    const file = join(tmp(), '.backend-mutation-progress');
    writeProgress(file, recordBatch(new Map(), batch));
    assert.ok(existsSync(file));
    assert.deepEqual(classifyFiles(batch, readProgress(file), { rerunChanged: true }).due, []);
  });
});
