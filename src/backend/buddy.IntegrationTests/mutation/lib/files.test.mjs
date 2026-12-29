import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { featureOf, groupBy, isMutable, listMutableFiles, unitOf } from './files.mjs';
import { makeTree } from './tree.testutil.mjs';

const trees = [];
after(() => trees.forEach((t) => t.cleanup()));

describe('mutable files', () => {
  test('applies the excludes, including Internal/Generated', () => {
    for (const p of ['obj/x.cs', 'Features/A/obj/x.cs', 'bin/x.cs', 'Features/A/B/Res.Designer.cs', 'Features/A/B/X.g.cs', 'Internal/Generated/WolverineHandlers/H1.cs', 'Features/A/B/readme.md'])
      assert.equal(isMutable(p), false, p);
    for (const p of ['Program.cs', 'Features/A/B/Handler.cs', 'Common/Http/X.cs', 'Internal/Other.cs']) assert.equal(isMutable(p), true, p);
  });

  test('lists a tree sorted, skipping excluded files and folders', () => {
    const t = makeTree({
      'Program.cs': '', 'Email/Mailer.cs': '', 'Features/G/CreateChild/H.cs': '', 'Features/G/G.cs': '',
      'Internal/Generated/H.cs': '', 'obj/a.cs': '', 'Features/G/CreateChild/obj/b.cs': '', 'Serialization/R.Designer.cs': '',
    });
    trees.push(t);
    assert.deepEqual(listMutableFiles(t.root), ['Email/Mailer.cs', 'Features/G/CreateChild/H.cs', 'Features/G/G.cs', 'Program.cs']);
  });
});

describe('units and features', () => {
  test('feature', () => {
    assert.equal(featureOf('Features/G/CreateChild/H.cs'), 'Features/G');
    assert.equal(featureOf('Features/G/G.cs'), 'Features/G');
    assert.equal(featureOf('Common/Http/X.cs'), 'Common/Http');
    assert.equal(featureOf('Common/X.cs'), 'Common');
    assert.equal(featureOf('Email/M.cs'), 'Email');
    assert.equal(featureOf('Program.cs'), '.');
  });
  test('unit: a use case folder includes nested folders; loose domain files form their own unit', () => {
    assert.equal(unitOf('Features/G/CreateChild/Sub/Deep/H.cs'), 'Features/G/CreateChild');
    assert.equal(unitOf('Features/G/G.cs'), 'Features/G');
    assert.equal(unitOf('Common/Http/X.cs'), 'Common/Http');
    assert.equal(unitOf('Serialization/A/B.cs'), 'Serialization');
  });
  test('groupBy sorts keys and members', () => {
    const g = groupBy(['b/2', 'a/2', 'b/1'], (p) => p.split('/')[0]);
    assert.deepEqual([...g], [['a', ['a/2']], ['b', ['b/1', 'b/2']]]);
  });
});
