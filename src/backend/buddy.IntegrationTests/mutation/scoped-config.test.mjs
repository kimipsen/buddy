// Tests of .claude/skills/mutation-fix-backend/scoped-config.mjs. The script is real; the stryker-config.json
// it reads is the checked-in one, copied to a temp dir.
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const script = resolve(here, '../../../../.claude/skills/mutation-fix-backend/scoped-config.mjs');
let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'scoped-config-'));
  copyFileSync(join(here, '../stryker-config.json'), join(dir, 'stryker-config.json'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const generate = (...args) => {
  const r = spawnSync(process.execPath, [script, '--out', join(dir, 'out.json'), ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const cfg = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8'));
  return cfg;
};

describe('scoped-config.mjs', () => {
  it('without the new flags writes exactly what it wrote before (snapshot of the call from the skill)', () => {
    const cfg = generate('--concurrency', '2', 'Features/Guardians/CreateChild/**/*.cs', 'buddy/Common/X.cs');
    cfg['stryker-config'].solution = '<ABS>/backend.slnx';
    const snapshot = JSON.parse(readFileSync(join(here, 'fixtures/scoped-config.snapshot.json'), 'utf8'));
    assert.deepEqual(cfg, snapshot);
  });

  it('--test-filter sets test-case-filter, and an empty one clears it', () => {
    const cfg = generate('--test-filter', 'FullyQualifiedName~a.|FullyQualifiedName~b.', 'Common/X.cs');
    assert.equal(cfg['stryker-config']['test-case-filter'], 'FullyQualifiedName~a.|FullyQualifiedName~b.');
    assert.equal(generate('--test-filter', '', 'Common/X.cs')['stryker-config']['test-case-filter'], '');
  });

  it('passes span patterns through unchanged and adds the Json reporter', () => {
    const cfg = generate('Features/D/U/A.cs{9..14}{20..30}');
    assert.equal(cfg['stryker-config'].mutate[0], 'Features/D/U/A.cs{9..14}{20..30}');
    assert.ok(cfg['stryker-config'].reporters.includes('Json'));
  });
});
