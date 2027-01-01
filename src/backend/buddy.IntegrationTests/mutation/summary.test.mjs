// Tests of summary.mjs on fixtures (hand-written results stores and batch-run files). Nothing is
// faked beyond the inputs: the score, merge, aggregate, markdown and CLI run for real.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import {
  aggregate, collectBatches, formatScore, main, mergeStores, parseArgs, renderSummary, score, sumCounts,
} from './summary.mjs';

const dirs = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'summary-'));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const c = (killed = 0, timeout = 0, survived = 0, noCoverage = 0, compileError = 0, ignored = 0, notVerified = 0) => ({
  killed, timeout, survived, noCoverage, notVerified, compileError, ignored,
});
const surv = (line, status = 'Survived') => ({ line, mutator: 'Boolean', original: 'true', replacement: 'false', status, by: null });
const entry = (counts, survivors = [], testedAt = '2026-12-29T02:00:00Z') => ({ fingerprint: 'fp', testedAt, counts, survivors });

describe('score', () => {
  test("the issue's CreateChild run: 11 killed, 1 survived, 2 no coverage is 78.57 %", () => {
    const counts = c(11, 0, 1, 2);
    assert.equal(score(counts).toFixed(2), '78.57');
    assert.equal(formatScore(counts), '78.57 %');
  });

  test('timeouts count as detected', () => {
    assert.equal(score(c(5, 5, 0, 0)), 100);
    assert.equal(score(c(0, 1, 1, 0)), 50);
  });

  test('survived and no coverage both lower the score', () => {
    assert.equal(score(c(1, 0, 1, 0)), 50);
    assert.equal(score(c(1, 0, 0, 1)), 50);
  });

  test('compile errors and ignored mutants are outside the denominator', () => {
    assert.equal(score(c(3, 0, 1, 0, 100, 100)), 75);
  });

  test('nothing in the denominator gives null and "n/a"', () => {
    assert.equal(score(c(0, 0, 0, 0, 4, 2)), null);
    assert.equal(formatScore(c()), 'n/a');
    assert.equal(formatScore({}), 'n/a');
  });
});

describe('score and not verified', () => {
  test('notVerified is not in the denominator', () => {
    assert.equal(score(c(3, 0, 1, 0, 0, 0, 100)), 75);
    assert.equal(score(c(0, 0, 0, 0, 0, 0, 5)), null);
    assert.equal(score(c(1, 0, 0, 1, 0, 0, 9)), 50);
  });
});

describe('sumCounts and mergeStores', () => {
  test('sumCounts adds every key and tolerates missing counts', () => {
    assert.deepEqual(sumCounts([c(1, 2, 3, 4, 5, 6, 7), c(1, 1, 1, 1, 1, 1, 1), undefined]), c(2, 3, 4, 5, 6, 7, 8));
  });

  test('per file the newest testedAt wins across shards', () => {
    const a = { 'A.cs': entry(c(1), [], '2026-12-28T02:00:00Z'), 'B.cs': entry(c(2), [], '2026-12-29T02:00:00Z') };
    const b = { 'A.cs': entry(c(9), [], '2026-12-29T02:00:00Z'), 'C.cs': entry(c(3), [], '2026-12-27T02:00:00Z') };
    const merged = mergeStores([a, b]);
    assert.deepEqual(Object.keys(merged).sort(), ['A.cs', 'B.cs', 'C.cs']);
    assert.equal(merged['A.cs'].counts.killed, 9);
    assert.equal(mergeStores([b, a])['A.cs'].counts.killed, 9);
  });

  test('no stores give an empty store', () => {
    assert.deepEqual(mergeStores([]), {});
  });
});

describe('aggregate', () => {
  const store = {
    'B.cs': entry(c(2, 1, 1, 0, 3), [surv(4), { ...surv(9), status: 'Killed', by: 'feature' }]),
    'A.cs': entry(c(9, 0, 0, 2, 0, 1), [surv(2, 'NoCoverage'), surv(3, 'NoCoverage')]),
    'Z.cs': entry(c(0, 0, 0, 0, 5)),
  };
  const agg = aggregate(store, { filesTotal: 10, stale: 2, untested: 5 });

  test('totals, score and file counts', () => {
    assert.deepEqual(agg.totals, c(11, 1, 1, 2, 8, 1));
    assert.equal(agg.score, (12 / 15) * 100);
    assert.equal(agg.filesCovered, 3);
    assert.equal(agg.filesTotal, 10);
    assert.equal(agg.stale, 2);
    assert.equal(agg.untested, 5);
  });

  test('open survivors only: a survivor killed by the re-check is not listed', () => {
    assert.equal(agg.openSurvivors, 3);
    assert.deepEqual(Object.keys(agg.survivors), ['A.cs', 'B.cs']);
    assert.deepEqual(agg.survivors['B.cs'].map((s) => s.line), [4]);
  });

  test('notVerified and the files it comes from, sorted by path; none when zero', () => {
    assert.equal(agg.notVerified, 0);
    assert.deepEqual(agg.notVerifiedFiles, {});
    const withUnverified = aggregate({
      'Z.cs': entry(c(1, 0, 0, 0, 0, 0, 2)),
      'A.cs': entry(c(1, 0, 0, 0, 0, 0, 3)),
      'M.cs': entry(c(1)),
    });
    assert.equal(withUnverified.notVerified, 5);
    assert.deepEqual(Object.entries(withUnverified.notVerifiedFiles), [['A.cs', 3], ['Z.cs', 2]]);
    assert.equal(withUnverified.score, 100);
  });

  test('optional numbers default to null', () => {
    const bare = aggregate({});
    assert.equal(bare.filesTotal, null);
    assert.equal(bare.stale, null);
    assert.equal(bare.untested, null);
    assert.equal(bare.score, null);
    assert.equal(bare.filesCovered, 0);
  });
});

describe('renderSummary', () => {
  const store = { 'A.cs': entry(c(11, 0, 1, 2, 2)) };
  const finished = {
    key: 'Features/Guardians', files: 4, minutes: 17, status: 'finished', reason: '', tail: [], counts: c(11, 0, 1, 2),
  };
  const failed = {
    key: 'Features/Tasks', files: 3, minutes: 6, status: 'failed', reason: 'batch Features/Tasks exited with status 1', tail: ['line one', 'Build FAILED | x'],
  };
  const discarded = { key: 'Features/Meals', files: 2, minutes: 40, status: 'discarded', reason: 'deadline', tail: [] };

  test('shows the score, a column per status with timeouts apart, and files covered of total', () => {
    const md = renderSummary(aggregate(store, { filesTotal: 120, stale: 3, untested: 40 }));
    assert.match(md, /^## Backend mutation testing/);
    assert.match(md, /\*\*Score:\*\* 78\.57 %/);
    assert.match(md, /\| Killed \| Timed out \| Survived \| No coverage \| Not verified \| Compile error \| Ignored \|/);
    assert.match(md, /\| 11 \| 0 \| 1 \| 2 \| 0 \| 2 \| 0 \|/);
    assert.match(md, /\*\*Files covered:\*\* 1 of 120, stale: 3, untested: 40/);
  });

  test('without a total, the covered line has no "of"', () => {
    const md = renderSummary(aggregate(store));
    assert.match(md, /\*\*Files covered:\*\* 1\n/);
    assert.ok(!md.includes('stale'));
  });

  test('a custom title', () => {
    assert.match(renderSummary(aggregate(store), [], { title: 'Total' }), /^## Total/);
  });

  test('a row per finished batch with minutes and its own score', () => {
    const md = renderSummary(aggregate(store), [{ shard: 2, batches: [finished] }]);
    assert.match(md, /### Batches/);
    assert.match(md, /\| 2 \| Features\/Guardians \| 4 \| 17 \| 11 \| 0 \| 1 \| 2 \| 0 \| 78\.57 % \|/);
    assert.match(md, /Batch time: 17 min in 1 batch\(es\)\./);
    assert.ok(!md.includes('Failed and discarded'));
  });

  test('failed and discarded batches are listed with the reason and the last log lines', () => {
    const md = renderSummary(aggregate(store), [{ shard: 1, batches: [finished, failed, discarded] }]);
    assert.match(md, /### Failed and discarded batches/);
    assert.match(md, /\| 1 \| Features\/Tasks \| failed \| batch Features\/Tasks exited with status 1 \| 6 \|/);
    assert.match(md, /\| 1 \| Features\/Meals \| discarded \| deadline: was cut off by the batch cap \(or the shard budget\); it will be tried again tomorrow \| 40 \|/);
    assert.match(md, /<summary>Features\/Tasks: last log lines<\/summary>/);
    assert.match(md, /```\nline one\nBuild FAILED \| x\n```/);
    assert.ok(!md.includes('Features/Meals: last log lines'), 'no tail, no details block');
  });

  test('a run where nothing finished says so instead of looking green', () => {
    const md = renderSummary(aggregate(store), [{ shard: 1, skipped: 3, batches: [failed] }]);
    assert.match(md, /\*\*No batch finished in this run\*\* \(1 failed or discarded, 3 not started\)/);
  });

  test('a batch-budget or deadline discard on a green night says it was cut off and is tried again tomorrow', () => {
    const batchBudget = { ...discarded, key: 'Features/AiAssistant', reason: 'batch-budget' };
    const md = renderSummary(aggregate(store), [{ shard: 1, batches: [finished, batchBudget, discarded] }]);
    const cut = 'was cut off by the batch cap (or the shard budget); it will be tried again tomorrow';
    assert.match(md, new RegExp(`\\| 1 \\| Features/AiAssistant \\| discarded \\| batch-budget: ${cut.replace(/[()]/g, '\\$&')} \\| 40 \\|`));
    assert.equal(md.split(cut).length - 1, 2, 'one per cut-off row, in the one table');
    assert.equal(md.split('### Failed and discarded batches').length - 1, 1);
  });

  test('the no-batch-finished notice is absent when another batch finished, even with a batch-budget row', () => {
    const batchBudget = { ...discarded, reason: 'batch-budget' };
    const md = renderSummary(aggregate(store), [{ shard: 1, batches: [finished, batchBudget] }]);
    assert.match(md, /batch-budget: was cut off by the batch cap/);
    assert.ok(!md.includes('No batch finished'));
    const none = renderSummary(aggregate(store), [{ shard: 1, batches: [batchBudget] }]);
    assert.match(none, /\*\*No batch finished in this run\*\* \(1 failed or discarded, 0 not started\)/);
  });

  test('batches not started because of the budget are mentioned', () => {
    const md = renderSummary(aggregate(store), [{ shard: 1, skipped: 5, batches: [finished] }]);
    assert.match(md, /5 batch\(es\) not started \(budget reached\)/);
    assert.ok(!md.includes('No batch finished'));
  });

  test('a run that had nothing to do shows neither warning', () => {
    const md = renderSummary(aggregate(store), [{ shard: 1, skipped: 0, batches: [] }]);
    assert.ok(!md.includes('No batch finished'));
    assert.ok(!md.includes('not started'));
  });

  test('the not verified line and file table appear only when something is not verified', () => {
    const none = renderSummary(aggregate(store));
    assert.ok(!none.includes('**Not verified:**'));
    assert.ok(!none.includes('### Not verified'));
    const md = renderSummary(aggregate({
      'A.cs': entry(c(3, 0, 1, 0, 0, 0, 2)),
      'B.cs': entry(c(1, 0, 0, 0, 0, 0, 1234)),
    }));
    assert.match(md, /\*\*Score:\*\* 80\.00 %/);
    assert.match(md, /\| 4 \| 0 \| 1 \| 0 \| 1,236 \| 0 \| 0 \|/);
    assert.match(md, /\*\*Not verified:\*\* 1,236 mutant\(s\)/);
    assert.match(md, /### Not verified: 1,236\n\n\| File \| Not verified \|\n\| --- \| --- \|\n\| A\.cs \| 2 \|\n\| B\.cs \| 1,234 \|/);
  });

  test('the per-batch table has a Not verified column', () => {
    const md = renderSummary(aggregate(store), [{ shard: 1, batches: [{ ...finished, counts: c(11, 0, 1, 2, 0, 0, 7) }] }]);
    assert.match(md, /\| No coverage \| Not verified \| Score \|/);
    assert.match(md, /\| 11 \| 0 \| 1 \| 2 \| 7 \| 78\.57 % \|/);
  });

  test('open survivors are counted and listed per file', () => {
    const md = renderSummary(aggregate({ 'B.cs': entry(c(1, 0, 2), [surv(1), surv(2)]) }));
    assert.match(md, /### Open survivors: 2/);
    assert.match(md, /\| B\.cs \| 2 \|/);
  });

  test('table cells escape pipes and newlines', () => {
    const md = renderSummary(aggregate({}), [{ batches: [{ ...failed, reason: 'a|b\nc' }] }]);
    assert.match(md, /a\\\|b c/);
  });

  test('batch rows without a counts object do not throw', () => {
    const md = renderSummary(aggregate({}), [{ batches: [{ ...finished, counts: null }] }]);
    assert.match(md, /\| n\/a \|/);
  });

  test('numbers use thousands separators', () => {
    const md = renderSummary(aggregate({ 'A.cs': entry(c(12900)) }, { filesTotal: 1234 }));
    assert.match(md, /\| 12,900 \|/);
    assert.match(md, /1 of 1,234/);
  });
});

describe('collectBatches', () => {
  test('numbers shards by position when the run has no shard, and keeps the order', () => {
    const rows = collectBatches([{ batches: [{ key: 'a' }] }, { shard: 7, batches: [{ key: 'b' }, { key: 'c' }] }, {}]);
    assert.deepEqual(rows.map((r) => [r.shard, r.key]), [[1, 'a'], [7, 'b'], [7, 'c']]);
  });
});

describe('parseArgs', () => {
  test('reads repeatable files and numbers', () => {
    const o = parseArgs(['--results', 'a', '--results', 'b', '--batch-run', 'r', '--files-total', '5', '--stale', '1', '--untested', '0', '--title', 'T', '--out', 'o', '--aggregate', 'g']);
    assert.deepEqual(o, { results: ['a', 'b'], batchRuns: ['r'], filesTotal: 5, stale: 1, untested: 0, title: 'T', out: 'o', aggregate: 'g' });
  });

  test('rejects unknown options, missing values and non-integers', () => {
    assert.throws(() => parseArgs(['--nope', 'x']), /unknown option --nope/);
    assert.throws(() => parseArgs(['--results']), /--results needs a value/);
    assert.throws(() => parseArgs(['--stale', '-1']), /--stale needs a non-negative integer/);
    assert.throws(() => parseArgs(['--files-total', 'x']), /--files-total needs a non-negative integer/);
  });
});

describe('main', () => {
  test('merges result files, writes markdown to stdout and the aggregate to a file', () => {
    const d = tmp();
    const r1 = join(d, 'r1.json');
    const r2 = join(d, 'r2.json');
    const run = join(d, 'batch-run.json');
    const agg = join(d, 'agg.json');
    writeFileSync(r1, JSON.stringify({ 'A.cs': entry(c(11, 0, 1, 2), [surv(1)]) }));
    writeFileSync(r2, JSON.stringify({ 'B.cs': entry(c(1)) }));
    writeFileSync(run, JSON.stringify({ shard: 1, skipped: 0, batches: [{ key: 'k', files: 1, minutes: 3, status: 'finished', counts: c(1) }] }));
    let text = '';
    main(['--results', r1, '--results', r2, '--batch-run', run, '--files-total', '4', '--aggregate', agg], { write: (s) => { text += s; } });
    assert.match(text, /\*\*Files covered:\*\* 2 of 4/);
    assert.match(text, /### Batches/);
    const written = JSON.parse(readFileSync(agg, 'utf8'));
    assert.equal(written.filesCovered, 2);
    assert.equal(written.totals.killed, 12);
    assert.equal(written.openSurvivors, 1);
  });

  test('--out writes the markdown to a file and nothing to stdout', () => {
    const d = tmp();
    const out = join(d, 'summary.md');
    let text = '';
    main(['--results', join(d, 'missing.json'), '--out', out], { write: (s) => { text += s; } });
    assert.equal(text, '');
    assert.match(readFileSync(out, 'utf8'), /\*\*Score:\*\* n\/a/);
  });

  test('a missing batch-run file (a shard that died early) is skipped', () => {
    const d = tmp();
    let text = '';
    main(['--batch-run', join(d, 'nope.json')], { write: (s) => { text += s; } });
    assert.ok(!text.includes('No batch finished'));
  });

  test('a corrupt batch-run file is an error', () => {
    const d = tmp();
    const bad = join(d, 'bad.json');
    writeFileSync(bad, '{');
    assert.throws(() => main(['--batch-run', bad], { write: () => {} }), SyntaxError);
  });
});
