// Runs the real mutation-download-slices.sh with a fake `gh` on PATH.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./mutation-download-slices.sh', import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// `gh api` prints $FAKE_NAMES (or fails); `gh run download` delivers the first $FAKE_GOOD slices
// and fails for the first $FAKE_FAILS calls.
const FAKE_GH = `#!/usr/bin/env bash
if [[ "$1" == "api" ]]; then
  [[ -z "\${FAKE_API_FAILS:-}" ]] || exit 1
  printf '%s' "$FAKE_NAMES"
  exit 0
fi
echo call >> "$FAKE_LOG"
calls="$(wc -l < "$FAKE_LOG")"
while [[ $# -gt 0 ]]; do [[ "$1" == "--dir" ]] && dir="$2"; shift; done
if [[ "$calls" -le "\${FAKE_FAILS:-0}" ]]; then
  mkdir -p "$dir/partial-$calls"; echo '{}' > "$dir/partial-$calls/mutation-shard.json"
  exit 1
fi
for i in $(seq 1 "$FAKE_GOOD"); do
  mkdir -p "$dir/frontend-mutation-shard-$i-2"
  echo '{}' > "$dir/frontend-mutation-shard-$i-2/mutation-shard.json"
done
`;

const TWO = 'stryker-progress\nfrontend-mutation-shard-1-2\nfrontend-mutation-shard-2-2\n';

function run(env) {
  const root = mkdtempSync(join(tmpdir(), 'mutation-download-'));
  roots.push(root);
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'bin/gh'), FAKE_GH);
  chmodSync(join(root, 'bin/gh'), 0o755);
  const log = join(root, 'log');
  const dir = join(root, 'slices');
  const result = spawnSync('bash', [SCRIPT, dir], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_RUN_ID: '1',
      RETRY_SECONDS: '0',
      FAKE_LOG: log,
      FAKE_NAMES: TWO,
      FAKE_GOOD: '2',
      ...env,
    },
  });
  const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').length : 0;
  return { ...result, calls, folders: existsSync(dir) ? readdirSync(dir).sort() : null };
}

describe('mutation-download-slices.sh', () => {
  it('downloads every slice', () => {
    const result = run({});
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.folders, [
      'frontend-mutation-shard-1-2',
      'frontend-mutation-shard-2-2',
    ]);
  });

  it('succeeds without downloading when no shard uploaded a slice', () => {
    const result = run({ FAKE_NAMES: 'stryker-progress\n' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.calls, 0);
    assert.deepEqual(result.folders, []);
    assert.match(result.stdout, /No shard uploaded results/);
  });

  it('retries a failed download and drops what arrived partially', () => {
    const result = run({ FAKE_FAILS: '2' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.calls, 3);
    assert.deepEqual(result.folders, [
      'frontend-mutation-shard-1-2',
      'frontend-mutation-shard-2-2',
    ]);
  });

  it('fails when the download keeps failing, is incomplete, or the list cannot be read', () => {
    for (const env of [{ FAKE_FAILS: '9' }, { FAKE_GOOD: '1' }, { FAKE_API_FAILS: '1' }]) {
      const result = run(env);
      assert.equal(result.status, 1, JSON.stringify(env));
      assert.match(result.stdout, /::error::Could not download/);
    }
  });
});
