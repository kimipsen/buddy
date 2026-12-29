import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { buildFilter, candidateFolders, recheckSelection, scanTests, selectTests } from './tests.mjs';
import { fact, makeTree, ns } from './tree.testutil.mjs';

const trees = [];
const tree = (files) => {
  const t = makeTree(files);
  trees.push(t);
  return t;
};
after(() => trees.forEach((t) => t.cleanup()));

const P = 'buddy.IntegrationTests.';
const base = {
  'Features/Guardians/CreateChild/CreateChildTests.cs': fact('Features.Guardians.CreateChild'),
  'Features/Guardians/CreateChildren/Tests.cs': fact('Features.Guardians.CreateChildren'),
  'Features/Guardians/GuardianTestHelpers.cs': ns('Features.Guardians') + 'public static class H {}\n',
  'Features/Guardians/DeleteChild/DeleteTests.cs': fact('Features.Guardians.DeleteChild'),
  'Features/Users/UserTests.cs': fact('Features.Users'),
  'Common/Http/HttpTests.cs': fact('Common.Http'),
  'SnapshotTests/S.cs': fact('SnapshotTests'),
  'EventShapeTests/E.cs': fact('EventShapeTests'),
  'Fixtures/BuddyApiFixture.cs': ns('Fixtures') + 'public class F {}\n',
  'bin/Debug/Ignored.cs': fact('Features.Ghost'),
  'mutation/Ignored.cs': fact('Features.Ghost2'),
};

describe('scanTests', () => {
  test('reads file-scoped namespaces of files with Fact/Theory, ignores build output and mutation', () => {
    const idx = scanTests(tree(base).root);
    assert.deepEqual([...idx.namespaces.keys()].toSorted(), [
      `${P}Common.Http`, `${P}EventShapeTests`, `${P}Features.Guardians.CreateChild`, `${P}Features.Guardians.CreateChildren`,
      `${P}Features.Guardians.DeleteChild`, `${P}Features.Users`, `${P}SnapshotTests`,
    ]);
    assert.ok(idx.noAttribute.includes('Features/Guardians/GuardianTestHelpers.cs'));
  });
});

describe('selectTests', () => {
  const idx = () => scanTests(tree(base).root);

  test('own folder first', () => {
    const s = selectTests('Features/Guardians/CreateChild/CreateChild.Validator.cs', idx());
    assert.deepEqual([s.kind, s.namespaces, s.folders], ['own', [`${P}Features.Guardians.CreateChild`], ['Features/Guardians/CreateChild']]);
    assert.match(s.reason, /own folder/);
  });

  test('walks up to the feature when the use case has no tests', () => {
    const s = selectTests('Features/Guardians/ListKids/ListKids.Handler.cs', idx());
    assert.deepEqual([s.kind, s.namespaces], ['feature', [`${P}Features.Guardians`]]);
    assert.match(s.reason, /feature's/);
  });

  test('walks up from a nested folder through the use case', () => {
    const s = selectTests('Features/Guardians/CreateChild/Sub/X.cs', idx());
    assert.equal(s.kind, 'parent');
    assert.deepEqual(s.namespaces, [`${P}Features.Guardians.CreateChild`]);
  });

  test('a loose domain file uses the feature tests', () => {
    const s = selectTests('Features/Users/UsersFeature.cs', idx());
    assert.deepEqual([s.kind, s.namespaces], ['own', [`${P}Features.Users`]]);
  });

  test('whole-suite fallback: no tests in the feature, Common, root file', () => {
    for (const p of ['Features/Nobody/Use/X.cs', 'Common/Nothing/X.cs', 'Program.cs', 'Email/M.cs']) {
      const s = selectTests(p, idx());
      assert.equal(s.kind, 'suite', p);
      assert.deepEqual(s.namespaces, []);
      assert.match(s.reason, /whole suite/);
    }
    assert.equal(selectTests('Common/Http/Y/X.cs', idx()).kind, 'feature');
  });

  test('fallback with a block-scoped test namespace logs why', () => {
    const t = tree({
      ...base,
      'Features/Blocky/Use/BlockTests.cs': 'namespace buddy.IntegrationTests.Features.Blocky.Use\n{\n  public class T { [Fact] public void A() {} }\n}\n',
    });
    const idx2 = scanTests(t.root);
    assert.deepEqual(idx2.blockScoped, ['Features/Blocky/Use/BlockTests.cs']);
    const s = selectTests('Features/Blocky/Use/Handler.cs', idx2);
    assert.equal(s.kind, 'suite');
    assert.match(s.reason, /1 test file\(s\) with a block-scoped namespace cannot be placed/);
  });

  test('fallback with a test base class file logs why', () => {
    const t = tree({
      ...base,
      'Features/Derived/Use/DerivedTests.cs': ns('Features.Derived.Use') + 'public class D : SomeBase {}\n',
    });
    const s = selectTests('Features/Derived/Use/Handler.cs', scanTests(t.root));
    assert.equal(s.kind, 'suite');
    assert.match(s.reason, /1 file\(s\) without \[Fact\]\/\[Theory\].*base class/);
  });

  test('candidateFolders', () => {
    assert.deepEqual(candidateFolders('Features/G/U/Sub/X.cs'), ['Features/G/U/Sub', 'Features/G/U', 'Features/G']);
    assert.deepEqual(candidateFolders('Program.cs'), []);
  });
});

describe('filters', () => {
  const idx = () => scanTests(tree(base).root);

  test('trailing dot, sorted, deduplicated, joined with |', () => {
    const i = idx();
    const sel = ['Features/Guardians/DeleteChild/A.cs', 'Features/Guardians/CreateChild/A.cs', 'Features/Guardians/CreateChild/B.cs'].map((p) => selectTests(p, i));
    assert.equal(
      buildFilter(sel),
      `FullyQualifiedName~${P}Features.Guardians.CreateChild.|FullyQualifiedName~${P}Features.Guardians.DeleteChild.`,
    );
  });

  test('one suite fallback makes the whole batch filter empty', () => {
    const i = idx();
    assert.equal(buildFilter([selectTests('Features/Users/U.cs', i), selectTests('Program.cs', i)]), '');
  });

  test('re-check: feature plus snapshot and event-shape tests, whole suite outside Features', () => {
    const i = idx();
    const r = recheckSelection('Features/Guardians/CreateChild/H.cs', i);
    assert.deepEqual(r.namespaces, [`${P}Features.Guardians`, `${P}SnapshotTests`, `${P}EventShapeTests`]);
    assert.deepEqual(r.added, [`${P}SnapshotTests`, `${P}EventShapeTests`]);
    assert.match(r.reason, /SnapshotTests/);
    for (const p of ['Common/Http/X.cs', 'Email/M.cs', 'Serialization/S.cs', 'Program.cs', 'Features/Nobody/U/X.cs'])
      assert.equal(recheckSelection(p, i).kind, 'suite', p);
  });

  test('the re-check does not change the first-pass selection', () => {
    const i = idx();
    const before = JSON.stringify(selectTests('Features/Guardians/CreateChild/H.cs', i));
    recheckSelection('Features/Guardians/CreateChild/H.cs', i);
    assert.equal(JSON.stringify(selectTests('Features/Guardians/CreateChild/H.cs', i)), before);
  });
});
