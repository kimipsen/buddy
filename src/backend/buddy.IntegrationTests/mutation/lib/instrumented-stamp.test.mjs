import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { join } from 'node:path';
import { CHECK_VERSION, computeStamp, stampFiles } from './instrumented-stamp.mjs';
import { makeTree } from './tree.testutil.mjs';

const trees = [];
after(() => trees.forEach((t) => t.cleanup()));

const FILES = {
  'repo/global.json': '{"sdk":{"version":"11.0.100"}}',
  'repo/src/backend/Directory.Build.props': '<Project/>',
  'repo/src/backend/Directory.Packages.props': '<Project/>',
  'repo/src/backend/dotnet-tools.json': '{}',
  'repo/src/backend/buddy/buddy.csproj': '<Project/>',
  'repo/src/backend/buddy/A.cs': 'class A {}',
  'repo/src/backend/buddy/Internal/Generated/G.cs': 'class G {}',
  'repo/src/backend/buddy/obj/O.cs': 'class O {}',
  'repo/src/backend/buddy/bin/B.cs': 'class B {}',
  'repo/src/backend/buddy/README.md': 'not part of it',
  'repo/src/backend/buddy.IntegrationTests/buddy.IntegrationTests.csproj': '<Project/>',
  'repo/src/backend/buddy.IntegrationTests/stryker-config.json': '{}',
  'repo/src/backend/buddy.IntegrationTests/T.cs': 'class T {}',
  'repo/src/backend/buddy.IntegrationTests/Fixtures/TestRealm.json': '{}',
  'repo/src/backend/buddy.IntegrationTests/Features/Mcp/Golden/m.json': '{}',
  'repo/src/backend/buddy.IntegrationTests/EventShapeTests/GoldenFiles/x/e.json': '{}',
  'repo/src/backend/buddy.IntegrationTests/Fixtures/Other.json': '{}',
  'repo/src/backend/buddy.IntegrationTests/mutation/batch.mjs': '// not part of it',
  'repo/src/backend/buddy.IntegrationTests/StrykerOutput/x.cs': 'class X {}',
};

function setup() {
  const t = makeTree(FILES);
  trees.push(t);
  const backend = join(t.root, 'repo/src/backend');
  return { t, backend, repo: join(t.root, 'repo'), stamp: () => computeStamp(backend, join(t.root, 'repo')) };
}

describe('instrumented-stamp', () => {
  test('covers the sources, build files, tool files and copied settings, and nothing else', () => {
    const { backend, repo } = setup();
    assert.deepEqual(
      stampFiles(backend, repo).map((f) => f.rel),
      [
        '<repo>/global.json',
        'Directory.Build.props',
        'Directory.Packages.props',
        'buddy.IntegrationTests/EventShapeTests/GoldenFiles/x/e.json',
        'buddy.IntegrationTests/Features/Mcp/Golden/m.json',
        'buddy.IntegrationTests/Fixtures/TestRealm.json',
        'buddy.IntegrationTests/T.cs',
        'buddy.IntegrationTests/buddy.IntegrationTests.csproj',
        'buddy.IntegrationTests/stryker-config.json',
        'buddy/A.cs',
        'buddy/buddy.csproj',
        'dotnet-tools.json',
      ],
    );
  });

  test('is stable, and changes for each kind of input', () => {
    const { t, stamp } = setup();
    const first = stamp();
    assert.match(first, /^[0-9a-f]{40}$/);
    assert.equal(stamp(), first);
    const edits = {
      'a source': ['repo/src/backend/buddy/A.cs', 'class A { int x; }'],
      'a csproj': ['repo/src/backend/buddy.IntegrationTests/buddy.IntegrationTests.csproj', '<Project Sdk="x"/>'],
      'Directory.Packages.props': ['repo/src/backend/Directory.Packages.props', '<Project>new</Project>'],
      'Directory.Build.props': ['repo/src/backend/Directory.Build.props', '<Project>new</Project>'],
      'global.json': ['repo/global.json', '{"sdk":{"version":"11.0.200"}}'],
      'dotnet-tools.json': ['repo/src/backend/dotnet-tools.json', '{"tools":{}}'],
      'stryker-config.json': ['repo/src/backend/buddy.IntegrationTests/stryker-config.json', '{"a":1}'],
      'a copied settings file': ['repo/src/backend/buddy.IntegrationTests/Fixtures/TestRealm.json', '{"realm":"x"}'],
      'a golden file': ['repo/src/backend/buddy.IntegrationTests/EventShapeTests/GoldenFiles/x/e.json', '{"e":1}'],
    };
    const seen = new Set([first]);
    for (const [what, [path, content]] of Object.entries(edits)) {
      const original = FILES[path];
      t.write(path, content);
      const changed = stamp();
      assert.ok(!seen.has(changed), `${what} must change the stamp`);
      seen.add(changed);
      t.write(path, original);
      assert.equal(stamp(), first, `${what} restored`);
    }
  });

  test('ignores obj, bin, Internal/Generated, StrykerOutput, other json and non-source files', () => {
    const { t, stamp } = setup();
    const first = stamp();
    for (const path of [
      'repo/src/backend/buddy/Internal/Generated/G.cs',
      'repo/src/backend/buddy/obj/O.cs',
      'repo/src/backend/buddy/bin/B.cs',
      'repo/src/backend/buddy/README.md',
      'repo/src/backend/buddy.IntegrationTests/Fixtures/Other.json',
      'repo/src/backend/buddy.IntegrationTests/mutation/batch.mjs',
      'repo/src/backend/buddy.IntegrationTests/StrykerOutput/x.cs',
    ]) {
      t.write(path, 'changed');
      assert.equal(stamp(), first, path);
    }
    t.write('repo/src/backend/buddy/New.cs', 'class N {}');
    assert.notEqual(stamp(), first, 'a new source file');
  });

  test('depends on CHECK_VERSION', () => {
    assert.match(CHECK_VERSION, /^instrumented-check-v\d+$/);
  });
});
