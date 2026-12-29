import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { assignShards, describeBatch, planAll, planBatches } from './plan.mjs';
import { recheckSelection, scanTests, selectTests } from './tests.mjs';
import { fact, makeTree } from './tree.testutil.mjs';

const trees = [];
const tree = (files) => {
  const t = makeTree(files);
  trees.push(t);
  return t;
};
after(() => trees.forEach((t) => t.cleanup()));

const own = { kind: 'own' };
const suite = { kind: 'suite' };
const entries = (paths, selection = own) => paths.map((path) => ({ path, selection }));
const numbered = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}/F${String(i).padStart(3, '0')}.cs`);

describe('planBatches', () => {
  test('joins the units of one feature in sorted order up to max-files, never across features', () => {
    const e = entries([...numbered('Features/A/U1', 3), ...numbered('Features/A/U2', 3), ...numbered('Features/A/U3', 3), ...numbered('Features/B/U1', 2)]);
    const batches = planBatches(e, { maxFiles: 6 });
    assert.deepEqual(batches.map((b) => [b.key, b.units, b.files.length]), [
      ['Features/A/U1', ['Features/A/U1', 'Features/A/U2'], 6],
      ['Features/A/U3', ['Features/A/U3'], 3],
      ['Features/B/U1', ['Features/B/U1'], 2],
    ]);
  });

  test('a unit larger than the cap is a batch alone, and does not swallow its neighbours', () => {
    const e = entries([...numbered('Features/A/U1', 2), ...numbered('Features/A/U2', 9), ...numbered('Features/A/U3', 2)]);
    const batches = planBatches(e, { maxFiles: 4 });
    assert.deepEqual(batches.map((b) => [b.units, b.files.length]), [[['Features/A/U1'], 2], [['Features/A/U2'], 9], [['Features/A/U3'], 2]]);
  });

  test('a file whose tests fall back to the whole suite is a batch alone', () => {
    const e = [...entries(numbered('Features/A/U1', 2)), ...entries(['Features/A/U1/Lone.cs'], suite)];
    const batches = planBatches(e, { maxFiles: 10 });
    assert.deepEqual(batches.map((b) => [b.key, b.files.length]), [['Features/A/U1', 2], ['Features/A/U1/Lone.cs', 1]]);
  });

  test('every file is in exactly one batch', () => {
    const paths = [...numbered('Features/A/U1', 5), ...numbered('Features/A/U2', 7), ...numbered('Common/Http', 4), 'Program.cs'];
    const all = planBatches(entries(paths), { maxFiles: 6 }).flatMap((b) => b.files);
    assert.deepEqual(all.toSorted(), paths.toSorted());
  });
});

describe('assignShards', () => {
  const mk = (sizes) => sizes.map((n, i) => ({ key: `b${String(i).padStart(2, '0')}`, files: numbered(`k${i}`, n) }));

  test('every batch in exactly one shard, balanced by rounded size', () => {
    const batches = mk([100, 90, 80, 60, 50, 40, 30, 20, 10]);
    const shards = assignShards(batches, 3);
    const keys = shards.flatMap((s) => s.batches.map((b) => b.key)).toSorted();
    assert.deepEqual(keys, batches.map((b) => b.key));
    const weights = shards.map((s) => s.weight);
    assert.ok(Math.max(...weights) - Math.min(...weights) <= 25, weights.join());
  });

  test('deterministic whatever the input order', () => {
    const batches = mk([30, 30, 30, 70, 10, 55]);
    const a = assignShards(batches, 3).map((s) => s.batches.map((b) => b.key));
    const b = assignShards(batches.toReversed(), 3).map((s) => s.batches.map((x) => x.key));
    assert.deepEqual(a, b);
  });

  test('stable under a one-file change that stays within the rounding step', () => {
    const batches = mk([30, 55, 70, 10, 90]);
    const before = assignShards(batches, 2).map((s) => s.batches.map((b) => b.key));
    const changed = batches.map((b, i) => (i === 1 ? { ...b, files: [...b.files, 'extra.cs'] } : b)); // 55 -> 56, still 75
    assert.deepEqual(assignShards(changed, 2).map((s) => s.batches.map((b) => b.key)), before);
  });

  test('more shards than batches leaves empty shards; invalid counts throw', () => {
    assert.deepEqual(assignShards(mk([5]), 3).map((s) => s.batches.length), [1, 0, 0]);
    assert.throws(() => assignShards(mk([5]), 0), /positive integer/);
  });
});

describe('describeBatch and planAll', () => {
  const files = {
    'src/Features/G/CreateChild/CreateChild.Handler.cs': 'class A {}',
    'src/Features/G/CreateChild/CreateChild.Validator.cs': 'class B {}',
    'src/Features/G/ListKids/ListKids.Handler.cs': 'class C {}',
    'src/Features/Nobody/Use/X.cs': 'class D {}',
    'src/Program.cs': 'class P {}',
    'src/Internal/Generated/H.cs': 'class Gen {}',
    'tests/Features/G/CreateChild/T.cs': fact('Features.G.CreateChild'),
    'tests/Features/G/GTests.cs': fact('Features.G'),
    'tests/SnapshotTests/S.cs': fact('SnapshotTests'),
    'tests/EventShapeTests/E.cs': fact('EventShapeTests'),
    'tools.json': JSON.stringify({ tools: { 'dotnet-stryker': { version: '5.2.0' } } }),
  };

  test('lists filters, fallbacks and the added re-check namespaces', () => {
    const t = tree(files);
    const plan = planAll({ sourceRoot: `${t.root}/src`, testRoot: `${t.root}/tests`, toolsJson: `${t.root}/tools.json`, maxFiles: 10 });
    assert.deepEqual(plan.files.map((f) => f.path), [
      'Features/G/CreateChild/CreateChild.Handler.cs', 'Features/G/CreateChild/CreateChild.Validator.cs',
      'Features/G/ListKids/ListKids.Handler.cs', 'Features/Nobody/Use/X.cs', 'Program.cs',
    ]);
    const g = plan.batches.find((b) => b.key === 'Features/G/CreateChild');
    assert.deepEqual(g.files.length, 3);
    const d = plan.described.get(g.key);
    assert.equal(d.filter, 'FullyQualifiedName~buddy.IntegrationTests.Features.G.|FullyQualifiedName~buddy.IntegrationTests.Features.G.CreateChild.');
    assert.equal(d.needsRecheck, true);
    assert.match(d.recheckFilter, /SnapshotTests\.$/);
    assert.ok(d.lines.some((l) => /added: .*EventShapeTests, .*SnapshotTests/.test(l)));
    assert.equal(d.suiteFallbacks, 0);
    const lone = plan.batches.find((b) => b.key === 'Features/Nobody/Use/X.cs');
    const dl = plan.described.get(lone.key);
    assert.equal(dl.filter, '');
    assert.equal(dl.needsRecheck, false);
    assert.equal(dl.suiteFallbacks, 1);
    assert.ok(dl.lines.some((l) => /fell back to the whole suite/.test(l)) && dl.lines.some((l) => /reason: no tests under/.test(l)));
  });

  test('the re-check filter does not change the first-pass filter', () => {
    const t = tree(files);
    const idx = scanTests(`${t.root}/tests`);
    const sel = new Map([['Features/G/ListKids/ListKids.Handler.cs', selectTests('Features/G/ListKids/ListKids.Handler.cs', idx)]]);
    const re = new Map([['Features/G/ListKids/ListKids.Handler.cs', recheckSelection('Features/G/ListKids/ListKids.Handler.cs', idx)]]);
    const batch = { key: 'k', files: ['Features/G/ListKids/ListKids.Handler.cs'] };
    assert.equal(describeBatch(batch, sel, re).filter, 'FullyQualifiedName~buddy.IntegrationTests.Features.G.');
  });
});
