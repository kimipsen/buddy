import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { createFingerprinter, readStrykerVersion } from './fingerprint.mjs';
import { selectTests, scanTests } from './tests.mjs';
import { fact, makeTree } from './tree.testutil.mjs';

const trees = [];
after(() => trees.forEach((t) => t.cleanup()));

const SRC = 'Features/G/CreateChild/H.cs';
const OTHER_SRC = 'Features/H/Use/X.cs';
function setup() {
  const t = makeTree({
    [`src/${SRC}`]: 'class H { }',
    [`src/${OTHER_SRC}`]: 'class X { }',
    'tests/Features/G/CreateChild/T.cs': fact('Features.G.CreateChild'),
    'tests/Features/G/CreateChild/Sub/T2.cs': fact('Features.G.CreateChild.Sub'),
    'tests/Features/G/Other/T.cs': fact('Features.G.Other'),
    'tests/Features/H/Use/T.cs': fact('Features.H.Use'),
    'tests/Fixtures/F.cs': 'class F {}',
    'tools.json': JSON.stringify({ tools: { 'dotnet-stryker': { version: '5.2.0' } } }),
  });
  trees.push(t);
  const fp = (version = '5.2.0', path = SRC) => {
    const sel = selectTests(path, scanTests(`${t.root}/tests`));
    return createFingerprinter({ sourceRoot: `${t.root}/src`, testRoot: `${t.root}/tests`, strykerVersion: version })(path, sel);
  };
  return { t, fp };
}

describe('fingerprint', () => {
  test('12 hex characters and stable', () => {
    const { fp } = setup();
    assert.match(fp(), /^[0-9a-f]{12}$/);
    assert.equal(fp(), fp());
  });

  test('changes for a source change, a selected test change and a test in a sub-namespace', () => {
    for (const [path, content] of [[`src/${SRC}`, 'class H { int x; }'], ['tests/Features/G/CreateChild/T.cs', fact('Features.G.CreateChild') + '// edit'], ['tests/Features/G/CreateChild/Sub/T2.cs', '// edit']]) {
      const { t, fp } = setup();
      const before = fp();
      t.write(path, content);
      assert.notEqual(fp(), before, path);
    }
  });

  test('does not change for an unrelated test, another feature, a shared fixture or a new unrelated file', () => {
    for (const [path, content] of [['tests/Features/G/Other/T.cs', '// edit'], ['tests/Features/H/Use/T.cs', '// edit'], ['tests/Fixtures/F.cs', 'class F { int y; }'], ['src/' + OTHER_SRC, 'class X { int z; }']]) {
      const { t, fp } = setup();
      const before = fp();
      t.write(path, content);
      assert.equal(fp(), before, path);
    }
  });

  test('another file in the same folder shares the tests but not the source part', () => {
    const { fp } = setup();
    assert.notEqual(fp('5.2.0', SRC), fp('5.2.0', OTHER_SRC));
  });

  test('changes with the Stryker version', () => {
    const { fp } = setup();
    assert.notEqual(fp('5.2.0'), fp('5.3.0'));
  });

  test('a whole-suite selection changes for any test but not for a fixture', () => {
    const { t } = setup();
    t.write('src/Program.cs', 'class P {}');
    const make = () => createFingerprinter({ sourceRoot: `${t.root}/src`, testRoot: `${t.root}/tests`, strykerVersion: '5.2.0' })('Program.cs', selectTests('Program.cs', scanTests(`${t.root}/tests`)));
    const before = make();
    t.write('tests/Fixtures/F.cs', 'class F { int y; }');
    assert.equal(make(), before);
    t.write('tests/Features/H/Use/T.cs', '// edit');
    assert.notEqual(make(), before);
  });
});

describe('readStrykerVersion', () => {
  test('reads the pinned version', () => {
    const { t } = setup();
    assert.equal(readStrykerVersion(`${t.root}/tools.json`), '5.2.0');
  });
  test('the repository manifest pins one', () => {
    assert.match(readStrykerVersion(new URL('../../../dotnet-tools.json', import.meta.url).pathname), /^\d+\.\d+\.\d+/);
  });
  test('a changed version changes the fingerprint via the manifest', () => {
    const { t, fp } = setup();
    const before = fp(readStrykerVersion(`${t.root}/tools.json`));
    t.write('tools.json', JSON.stringify({ tools: { 'dotnet-stryker': { version: '5.3.0' } } }));
    assert.notEqual(fp(readStrykerVersion(`${t.root}/tools.json`)), before);
  });
  test('throws when not pinned', () => {
    const { t } = setup();
    t.write('tools.json', '{"tools":{}}');
    assert.throws(() => readStrykerVersion(`${t.root}/tools.json`), /not pinned/);
  });
});
