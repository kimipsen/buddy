import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import {
  dropMissing, emptyCounts, keepSpanKills, mergeRecheck, mergeResults, notVerifiedMutants, openSurvivors, originalSnippet, readResults, reduceRecheck,
  reduceReport, unsettledSurvivors, writeResults,
} from './results.mjs';

const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const loc = (line, c1, c2, endLine = line) => ({ start: { line, column: c1 }, end: { line: endLine, column: c2 } });
const m = (status, line, mutator = 'Boolean', replacement = 'false', extra = {}) => ({
  id: `${line}-${status}`, mutatorName: mutator, replacement, status, location: loc(line, 1, 5), ...extra,
});
const AT = '2026-12-29T02:00:00Z';
const P = 'Features/Guardians/CreateChild/CreateChild.Validator.cs';

const source = 'true;\nfalse;\nx == y;\n';
const report = {
  projectRoot: '/work/src/backend/buddy',
  files: {
    [`/work/src/backend/buddy/${P}`]: {
      source,
      mutants: [m('Killed', 1), m('Timeout', 1, 'Block'), m('Survived', 2), m('NoCoverage', 3, 'Equality', '!='),
        m('CompileError', 3, 'Linq'), m('Ignored', 1, 'String'), m('Pending', 1)],
    },
    // outside the run's mutate scope: only "Removed by mutate filter" mutants
    '/work/src/backend/buddy/Features/Other.cs': {
      source: 'a;', mutants: [m('Ignored', 1, 'Boolean', 'x', { statusReason: 'Removed by mutate filter' })],
    },
    '/work/src/backend/buddy/Features/Empty.cs': { source: '', mutants: [] },
  },
};

describe('reduceReport', () => {
  const entries = reduceReport(report, [{ path: P, fingerprint: 'fp1' }], AT);

  test('counts every status, Pending is not counted', () => {
    assert.deepEqual(entries[P].counts, { killed: 1, timeout: 1, survived: 1, noCoverage: 1, notVerified: 0, compileError: 1, ignored: 1 });
  });

  test('keeps fingerprint and testedAt', () => {
    assert.equal(entries[P].fingerprint, 'fp1');
    assert.equal(entries[P].testedAt, AT);
  });

  test('lists Survived and NoCoverage mutants as survivors, sorted by line, with the original text', () => {
    assert.deepEqual(entries[P].survivors, [
      { line: 2, mutator: 'Boolean', original: 'fals', replacement: 'false', status: 'Survived', by: null },
      { line: 3, mutator: 'Equality', original: 'x ==', replacement: '!=', status: 'NoCoverage', by: null },
    ]);
  });

  test('the entry holds no file source', () => {
    assert.ok(!JSON.stringify(entries).includes('class'));
    assert.deepEqual(Object.keys(entries[P]).sort(), ['counts', 'fingerprint', 'survivors', 'testedAt']);
  });

  test('files not in the batch are dropped', () => {
    assert.deepEqual(Object.keys(reduceReport(report, [{ path: P, fingerprint: 'x' }], AT)), [P]);
  });

  test('a batch file absent from the report gets zero counts', () => {
    const e = reduceReport(report, [{ path: 'Features/Missing.cs', fingerprint: 'z' }], AT);
    assert.deepEqual(e['Features/Missing.cs'].counts, emptyCounts());
    assert.deepEqual(e['Features/Missing.cs'].survivors, []);
  });

  test('a zero-mutant file and a file only "Removed by mutate filter" get zero counts', () => {
    const e = reduceReport(report, [{ path: 'Features/Empty.cs', fingerprint: 'a' }, { path: 'Features/Other.cs', fingerprint: 'b' }], AT);
    assert.deepEqual(e['Features/Empty.cs'].counts, emptyCounts());
    assert.deepEqual(e['Features/Other.cs'].counts, emptyCounts());
  });

  test('mutants removed by the filter are not counted in a file that also has real ones', () => {
    const r = { files: { 'a.cs': { source: 'x;', mutants: [m('Killed', 1), m('Ignored', 1, 'B', 'x', { statusReason: 'Removed by mutate filter' })] } } };
    assert.equal(reduceReport(r, [{ path: 'a.cs', fingerprint: '1' }], AT)['a.cs'].counts.ignored, 0);
  });

  test('matches Windows-style keys and a missing projectRoot by path suffix', () => {
    const r = { files: { 'C:\\w\\buddy\\Features\\A.cs': { source: 'x;', mutants: [m('Killed', 1)] } } };
    assert.equal(reduceReport(r, [{ path: 'Features/A.cs', fingerprint: '1' }], AT)['Features/A.cs'].counts.killed, 1);
  });

  test('an empty or missing report gives zero counts for the whole batch', () => {
    assert.deepEqual(reduceReport({}, [{ path: 'a.cs', fingerprint: '1' }], AT)['a.cs'].counts, emptyCounts());
    assert.deepEqual(reduceReport(undefined, [{ path: 'a.cs', fingerprint: '1' }], AT)['a.cs'].counts, emptyCounts());
  });
});

describe('reduceReport with coverage mode perTest', () => {
  const batch = [{ path: P, fingerprint: 'fp1' }];
  const entries = reduceReport(report, batch, AT, 'perTest');

  test('NoCoverage mutants are counted as notVerified, not as noCoverage or survived', () => {
    assert.deepEqual(entries[P].counts, { killed: 1, timeout: 1, survived: 1, noCoverage: 0, notVerified: 1, compileError: 1, ignored: 1 });
  });

  test('they are listed in unverified[] and are not survivors', () => {
    assert.deepEqual(entries[P].unverified, [
      { line: 3, mutator: 'Equality', original: 'x ==', replacement: '!=', status: 'NoCoverage', by: null },
    ]);
    assert.deepEqual(entries[P].survivors.map((s) => s.status), ['Survived']);
    assert.deepEqual(openSurvivors(entries[P]).map((s) => s.line), [2]);
  });

  test('unverified[] is sorted by line and mutator', () => {
    const r = { files: { 'a.cs': { source: 'x;\ny;\n', mutants: [m('NoCoverage', 2, 'B'), m('NoCoverage', 1, 'Z'), m('NoCoverage', 1, 'A')] } } };
    const e = reduceReport(r, [{ path: 'a.cs', fingerprint: '1' }], AT, 'perTest')['a.cs'];
    assert.deepEqual(e.unverified.map((u) => `${u.line}${u.mutator}`), ['1A', '1Z', '2B']);
    assert.equal(e.counts.notVerified, 3);
  });

  test('a batch file without mutants gets an empty unverified[]', () => {
    const e = reduceReport(report, [{ path: 'Features/Missing.cs', fingerprint: 'z' }], AT, 'perTest');
    assert.deepEqual(e['Features/Missing.cs'].unverified, []);
    assert.deepEqual(e['Features/Missing.cs'].counts, emptyCounts());
  });

  test('mode off, and no mode, keep NoCoverage as an open survivor and write no unverified[]', () => {
    for (const e of [reduceReport(report, batch, AT, 'off')[P], reduceReport(report, batch, AT)[P]]) {
      assert.equal(e.counts.noCoverage, 1);
      assert.equal(e.counts.notVerified, 0);
      assert.ok(!('unverified' in e));
      assert.deepEqual(openSurvivors(e).map((s) => s.status), ['Survived', 'NoCoverage']);
    }
  });

  test('reduceRecheck passes the mode on', () => {
    assert.equal(reduceRecheck(report, batch, AT, 'perTest')[P].counts.notVerified, 1);
    assert.equal(reduceRecheck(report, batch, AT, 'off')[P].counts.noCoverage, 1);
    assert.equal(reduceRecheck(report, batch, AT)[P].counts.noCoverage, 1);
  });
});

describe('notVerifiedMutants', () => {
  test('returns unverified[], and none for an old entry or an off run', () => {
    const u = { line: 1, mutator: 'B', original: 'a', replacement: 'b', status: 'NoCoverage', by: null };
    assert.deepEqual(notVerifiedMutants({ unverified: [u] }), [u]);
    assert.deepEqual(notVerifiedMutants({ survivors: [] }), []);
  });
});

describe('re-check with unverified mutants', () => {
  const s = { line: 2, mutator: 'Boolean', original: 'fals', replacement: 'false', status: 'Survived', by: null };
  const entry = { fingerprint: '1', testedAt: AT, counts: { ...emptyCounts(), survived: 1 }, survivors: [s] };
  const again = (extra) => ({ ...entry, survivors: [], killed: [], unverified: [], ...extra });

  test('a first-pass survivor the re-check lists as unverified stays Survived, counts unchanged', () => {
    const merged = mergeRecheck({ a: entry }, { a: again({ unverified: [{ ...s, status: 'NoCoverage' }] }) }, 'suite');
    assert.deepEqual(merged.a.survivors, [s]);
    assert.deepEqual(merged.a.counts, entry.counts);
  });

  test('a whole-file run is not needed for it: only a mutant the re-check does not list is unsettled', () => {
    assert.deepEqual(unsettledSurvivors(entry, again({ unverified: [{ ...s, status: 'NoCoverage' }] })), []);
    assert.deepEqual(unsettledSurvivors(entry, again({})), [s]);
    assert.deepEqual(unsettledSurvivors(entry, again({ survivors: [s] })), []);
    assert.deepEqual(unsettledSurvivors(entry, again({ killed: [s] })), []);
  });

  test('a kill of the span run survives a whole-file run that reports it as unverified or surviving', () => {
    const u = { ...s, status: 'NoCoverage' };
    for (const whole of [again({ unverified: [u] }), again({ survivors: [s] }), again({}), again({ killed: [s] })]) {
      const kept = keepSpanKills(again({ killed: [s] }), whole);
      assert.deepEqual(kept.killed, [s]);
      assert.equal(mergeRecheck({ a: entry }, { a: kept }, 'suite').a.counts.killed, 1);
    }
  });

  test('one span kill does not credit an identical twin that still survives', () => {
    const two = { ...entry, counts: { ...emptyCounts(), survived: 2 }, survivors: [s, { ...s }] };
    const kept = keepSpanKills(again({ killed: [s] }), again({ killed: [s], survivors: [s] }));
    const { counts } = mergeRecheck({ a: two }, { a: kept }, 'suite').a;
    assert.deepEqual([counts.killed, counts.survived], [1, 1]);
  });

  test('a re-check without unverified[] (an off run) merges as before', () => {
    const { unverified, ...plain } = again({ killed: [s] });
    const merged = mergeRecheck({ a: entry }, { a: plain }, 'feature');
    assert.equal(merged.a.counts.killed, 1);
    assert.equal(merged.a.survivors[0].status, 'Killed');
  });

  test('the entry keeps its own unverified[] through a merge', () => {
    const u = { ...s, line: 9, status: 'NoCoverage' };
    const merged = mergeRecheck({ a: { ...entry, unverified: [u], counts: { ...entry.counts, notVerified: 1 } } }, { a: again({ killed: [s] }) }, 'suite');
    assert.deepEqual(merged.a.unverified, [u]);
    assert.equal(merged.a.counts.notVerified, 1);
  });

  test('two identical survivors are settled one for one against unverified too', () => {
    const two = { ...entry, counts: { ...emptyCounts(), survived: 2 }, survivors: [s, { ...s }] };
    const merged = mergeRecheck({ a: two }, { a: again({ unverified: [{ ...s, status: 'NoCoverage' }], killed: [s] }) }, 'suite');
    assert.deepEqual(merged.a.survivors.map((x) => x.status), ['Survived', 'Killed']);
  });
});

describe('originalSnippet', () => {
  test('single line, multi line and missing location', () => {
    assert.equal(originalSnippet('abc def\nghi', loc(1, 5, 8)), 'def');
    assert.equal(originalSnippet('ab\ncd\nef', loc(1, 2, 2, 3)), 'b\ncd\ne');
    assert.equal(originalSnippet('abc', {}), '');
  });
});

describe('mergeRecheck', () => {
  const base = reduceReport(report, [{ path: P, fingerprint: 'fp1' }], AT);

  test('a survivor the re-check killed becomes Killed with `by`, and the counts move', () => {
    const recheck = { [P]: { ...base[P], survivors: [base[P].survivors[1]], killed: [base[P].survivors[0]] } }; // line 2 killed, line 3 remains
    const merged = mergeRecheck(base, recheck, 'feature');
    assert.equal(merged[P].counts.survived, 0);
    assert.equal(merged[P].counts.killed, 2);
    assert.equal(merged[P].counts.noCoverage, 1);
    assert.deepEqual(merged[P].survivors[0], { ...base[P].survivors[0], status: 'Killed', by: 'feature' });
    assert.deepEqual(openSurvivors(merged[P]).map((s) => s.line), [3]);
  });

  test('survivors that still survive stay open and unchanged', () => {
    const merged = mergeRecheck(base, { [P]: { ...base[P], killed: [] } }, 'suite');
    assert.deepEqual(merged[P], base[P]);
  });

  test('a NoCoverage mutant the wider run reaches but does not kill becomes Survived', () => {
    const second = { ...base[P].survivors[1], status: 'Survived' };
    const merged = mergeRecheck(base, { [P]: { ...base[P], survivors: [base[P].survivors[0], second], killed: [] } }, 'suite');
    assert.equal(merged[P].counts.noCoverage, 0);
    assert.equal(merged[P].counts.survived, 2);
  });

  test('files without a re-check entry are untouched, and the input is not mutated', () => {
    const snapshot = JSON.stringify(base);
    assert.deepEqual(mergeRecheck(base, {}, 'feature'), base);
    mergeRecheck(base, { [P]: { ...base[P], survivors: [], killed: base[P].survivors } }, 'feature');
    assert.equal(JSON.stringify(base), snapshot);
  });

  test('two identical survivors on one line are settled one for one', () => {
    const s = { line: 1, mutator: 'Boolean', original: 't', replacement: 'f', status: 'Survived', by: null };
    const entry = { fingerprint: '1', testedAt: AT, counts: { ...emptyCounts(), survived: 2 }, survivors: [s, { ...s }] };
    const merged = mergeRecheck({ a: entry }, { a: { ...entry, survivors: [s], killed: [s] } }, 'feature');
    assert.equal(merged.a.counts.survived, 1);
    assert.equal(merged.a.counts.killed, 1);
  });

  test('a survivor the re-check did not report is not credited as killed', () => {
    const merged = mergeRecheck(base, { [P]: { ...base[P], survivors: [], killed: [] } }, 'feature');
    assert.deepEqual(merged[P], base[P]);
    assert.equal(openSurvivors(merged[P]).length, 2);
  });
});

describe('store', () => {
  const e = (testedAt, fingerprint = 'f') => ({ fingerprint, testedAt, counts: emptyCounts(), survivors: [] });

  test('mergeResults keeps the entry with the newest testedAt per file', () => {
    const store = { a: e('2026-01-02'), b: e('2026-01-01') };
    const merged = mergeResults(store, { a: e('2026-01-01', 'old'), b: e('2026-01-03', 'new'), c: e('2026-01-01') });
    assert.equal(merged.a.fingerprint, 'f');
    assert.equal(merged.b.fingerprint, 'new');
    assert.ok(merged.c);
    assert.equal(store.b.fingerprint, 'f');
  });

  test('dropMissing removes files that no longer exist', () => {
    assert.deepEqual(Object.keys(dropMissing({ a: e('t'), b: e('t') }, ['b'])), ['b']);
  });

  test('write and read round-trip; a missing file reads as an empty store', () => {
    const dir = mkdtempSync(join(tmpdir(), 'results-test-'));
    dirs.push(dir);
    const file = join(dir, 'backend-mutation-results.json');
    assert.deepEqual(readResults(file), {});
    writeResults(file, { b: e('t'), a: e('t') });
    assert.deepEqual(Object.keys(readResults(file)), ['a', 'b']);
  });
});
