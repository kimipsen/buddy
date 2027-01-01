import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { assignShards, describeBatch, planAll, planBatches, splitUnit } from './plan.mjs';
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

  test('a unit larger than the cap is split apart from, and does not swallow, its neighbours', () => {
    const e = entries([...numbered('Features/A/U1', 2), ...numbered('Features/A/U2', 9), ...numbered('Features/A/U3', 2)]);
    const batches = planBatches(e, { maxFiles: 4 });
    assert.deepEqual(batches.map((b) => [b.units, b.files.length]), [[['Features/A/U1'], 2], [['Features/A/U2'], 3], [['Features/A/U2'], 3], [['Features/A/U2'], 3], [['Features/A/U3'], 2]]);
  });

  test('an over-cap folder is split into near-equal deterministic chunks', () => {
    const batches = planBatches(entries(numbered('Features/A/U1', 7)), { maxFiles: 3 });
    assert.deepEqual(batches.map((b) => [b.key, b.files.length, b.group]), [
      ['Features/A/U1 [1/3]', 3, 'Features/A/U1'], ['Features/A/U1 [2/3]', 2, 'Features/A/U1'], ['Features/A/U1 [3/3]', 2, 'Features/A/U1'],
    ]);
    assert.deepEqual(batches.flatMap((b) => b.files), numbered('Features/A/U1', 7));
    assert.deepEqual(batches.map((b) => b.units), batches.map(() => ['Features/A/U1']));
    assert.deepEqual(planBatches(entries(numbered('Features/A/U1', 7)), { maxFiles: 3 }), batches);
  });

  test('a folder at the cap is not split and keeps its key; one over the cap is', () => {
    const at = planBatches(entries(numbered('Features/A/U1', 3)), { maxFiles: 3 });
    assert.deepEqual(at.map((b) => [b.key, b.group]), [['Features/A/U1', undefined]]);
    const over = planBatches(entries(numbered('Features/A/U1', 4)), { maxFiles: 3 });
    assert.deepEqual(over.map((b) => [b.key, b.files.length]), [['Features/A/U1 [1/2]', 2], ['Features/A/U1 [2/2]', 2]]);
  });

  test('maxFiles 1 makes one chunk per file', () => {
    const batches = planBatches(entries(numbered('Features/A/U1', 3)), { maxFiles: 1 });
    assert.deepEqual(batches.map((b) => [b.key, b.files.length]), [['Features/A/U1 [1/3]', 1], ['Features/A/U1 [2/3]', 1], ['Features/A/U1 [3/3]', 1]]);
  });

  test('with ten or more chunks the index is zero-padded so key order is chunk order', () => {
    const batches = planBatches(entries(numbered('Features/A/U1', 11)), { maxFiles: 1 });
    const keys = batches.map((b) => b.key);
    assert.equal(keys[0], 'Features/A/U1 [01/11]');
    assert.equal(keys[10], 'Features/A/U1 [11/11]');
    assert.deepEqual(keys, keys.toSorted());
    assert.deepEqual(batches.flatMap((b) => b.files), numbered('Features/A/U1', 11));
    const shard = assignShards(batches, 2).find((s) => s.batches.length);
    assert.deepEqual(shard.batches.map((b) => b.key), keys);
  });

  test('suite-fallback files of an over-cap folder stay alone and are not chunked', () => {
    const e = [...entries(numbered('Features/A/U1', 5)), ...entries(['Features/A/U1/Lone.cs'], suite)];
    const batches = planBatches(e, { maxFiles: 2 });
    assert.deepEqual(batches.map((b) => [b.key, b.files.length]), [
      ['Features/A/U1 [1/3]', 2], ['Features/A/U1 [2/3]', 2], ['Features/A/U1 [3/3]', 1], ['Features/A/U1/Lone.cs', 1],
    ]);
  });

  test('an over-cap folder flushes the joined batch before it', () => {
    const e = entries([...numbered('Features/A/U1', 2), ...numbered('Features/A/U2', 5), ...numbered('Features/A/U3', 1)]);
    const batches = planBatches(e, { maxFiles: 3 });
    assert.deepEqual(batches.map((b) => [b.key, b.units.join()]), [
      ['Features/A/U1', 'Features/A/U1'], ['Features/A/U2 [1/2]', 'Features/A/U2'], ['Features/A/U2 [2/2]', 'Features/A/U2'], ['Features/A/U3', 'Features/A/U3'],
    ]);
  });

  test('splitUnit returns chunks with key, group, feature, units and files', () => {
    const files = numbered('Features/A/U1', 4);
    assert.deepEqual(splitUnit('Features/A/U1', files, 3), [
      { key: 'Features/A/U1 [1/2]', group: 'Features/A/U1', feature: 'Features/A', units: ['Features/A/U1'], files: files.slice(0, 2) },
      { key: 'Features/A/U1 [2/2]', group: 'Features/A/U1', feature: 'Features/A', units: ['Features/A/U1'], files: files.slice(2) },
    ]);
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

  test('the chunks of one folder share a shard, in key order', () => {
    const chunks = planBatches(entries(numbered('Features/A/Big', 9)), { maxFiles: 3 });
    const others = mk([40, 40, 40]);
    const shards = assignShards([...others, ...chunks], 3);
    const holding = shards.filter((s) => s.batches.some((b) => b.group === 'Features/A/Big'));
    assert.equal(holding.length, 1);
    assert.deepEqual(holding[0].batches.filter((b) => b.group).map((b) => b.key), chunks.map((b) => b.key));
  });

  test('shard assignment does not depend on maxFiles for other batches', () => {
    const others = mk([30, 55, 70, 10]);
    const small = planBatches(entries(numbered('Features/A/Big', 60)), { maxFiles: 5 });
    const huge = planBatches(entries(numbered('Features/A/Big', 60)), { maxFiles: 1000 });
    const place = (big) => Object.fromEntries(assignShards([...others, ...big], 3).flatMap((s) => s.batches.filter((b) => !b.group && b.key.startsWith('b')).map((b) => [b.key, s.index])));
    assert.deepEqual(place(small), place(huge));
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
