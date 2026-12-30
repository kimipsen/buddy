// Runs the real mutation-restore-progress.sh in a temp project with a fake `gh` on
// PATH, to test which artifact it restores and the progress_id output.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// `gh api` prints $FAKE_ARTIFACTS; `gh run download` copies $FAKE_DOWNLOAD into --dir.
const FAKE_GH = `#!/usr/bin/env bash
if [[ "$1" == "api" ]]; then
  cat "$FAKE_ARTIFACTS"
elif [[ "$1" == "run" && "$2" == "download" ]]; then
  echo "$3" > "$FAKE_GH_LOG"
  while [[ $# -gt 0 ]]; do [[ "$1" == "--dir" ]] && dir="$2"; shift; done
  cp -R "$FAKE_DOWNLOAD"/. "$dir"
else
  exit 2
fi
`;

function artifact(runId, branch, createdAt, { expired = false, repo = 1 } = {}) {
  return {
    id: 1000 + runId,
    expired,
    created_at: createdAt,
    workflow_run: { id: runId, head_branch: branch, head_repository_id: repo },
  };
}

/** A project with the script, a fake gh and (optionally) a downloadable artifact. */
function createProject(artifacts, { download = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-restore-'));
  roots.push(dir);
  mkdirSync(join(dir, 'scripts'));
  cpSync(
    join(here, 'mutation-restore-progress.sh'),
    join(dir, 'scripts/mutation-restore-progress.sh'),
  );
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'reports'));
  writeFileSync(join(dir, 'bin/gh'), FAKE_GH);
  chmodSync(join(dir, 'bin/gh'), 0o755);
  writeFileSync(join(dir, 'artifacts.json'), JSON.stringify({ artifacts }));
  if (download) {
    mkdirSync(join(dir, 'download/reports'), { recursive: true });
    writeFileSync(join(dir, 'download/reports/stryker-incremental.json'), '{"files":{}}');
    writeFileSync(join(dir, 'download/.mutation-batch-progress'), 'src/app/a.ts\nsrc/app/b.ts\n');
  }
  return dir;
}

function run(dir, env = {}) {
  const output = join(dir, 'github-output');
  const { GITHUB_OUTPUT, ...rest } = process.env;
  const result = spawnSync('bash', [join(dir, 'scripts/mutation-restore-progress.sh')], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...rest,
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
      FAKE_ARTIFACTS: join(dir, 'artifacts.json'),
      FAKE_DOWNLOAD: join(dir, 'download'),
      FAKE_GH_LOG: join(dir, 'gh.log'),
      GITHUB_REPOSITORY: 'owner/repo',
      GITHUB_REPOSITORY_ID: '1',
      GITHUB_REF_NAME: 'feature',
      DEFAULT_BRANCH: 'master',
      GITHUB_OUTPUT: output,
      ...env,
    },
  });
  return { ...result, output: existsSync(output) ? readFileSync(output, 'utf8') : null };
}

describe('mutation-restore-progress.sh', () => {
  it('restores the newest artifact of this branch and outputs its artifact id', () => {
    const dir = createProject([
      artifact(10, 'feature', '2026-01-01T00:00:00Z'),
      artifact(11, 'feature', '2026-01-02T00:00:00Z'),
      artifact(12, 'master', '2026-01-03T00:00:00Z'),
    ]);
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.output, 'progress_id=1011\n');
    assert.equal(readFileSync(join(dir, 'gh.log'), 'utf8').trim(), '11');
    assert.equal(
      readFileSync(join(dir, '.mutation-batch-progress'), 'utf8'),
      'src/app/a.ts\nsrc/app/b.ts\n',
    );
    assert.ok(existsSync(join(dir, 'reports/stryker-incremental.json')));
    assert.match(result.stdout, /Restored progress from run 11 \(2 file\(s\) covered\)/);
  });

  it('falls back to the default branch, skipping expired and fork artifacts', () => {
    const dir = createProject([
      artifact(20, 'feature', '2026-01-05T00:00:00Z', { expired: true }),
      artifact(21, 'feature', '2026-01-04T00:00:00Z', { repo: 2 }),
      artifact(22, 'master', '2026-01-03T00:00:00Z'),
    ]);
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.output, 'progress_id=1022\n');
  });

  it('writes no output and starts empty when no artifact is found', () => {
    const dir = createProject([artifact(30, 'other', '2026-01-01T00:00:00Z')], { download: false });
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.output, null);
    assert.equal(readFileSync(join(dir, '.mutation-batch-progress'), 'utf8'), '');
    assert.ok(!existsSync(join(dir, 'gh.log')));
    assert.match(result.stdout, /No saved progress found/);
  });

  it('restores the lineage file when the artifact has one, and never keeps an old one', () => {
    const dir = createProject([artifact(60, 'feature', '2026-01-01T00:00:00Z')]);
    const lineage = join(dir, '.mutation-batch-lineage');
    writeFileSync(lineage, 'old');
    assert.equal(run(dir).status, 0);
    assert.ok(!existsSync(lineage));
    writeFileSync(join(dir, 'download/.mutation-batch-lineage'), 'saved');
    assert.equal(run(dir).status, 0);
    assert.equal(readFileSync(lineage, 'utf8'), 'saved');
  });

  it('works without GITHUB_OUTPUT set', () => {
    const dir = createProject([artifact(40, 'feature', '2026-01-01T00:00:00Z')]);
    const result = run(dir, { GITHUB_OUTPUT: '' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.output, null);
    assert.match(result.stdout, /Restored progress from run 40/);
  });

  it('fails, and writes no output, when the artifact lacks a progress file', () => {
    const dir = createProject([artifact(50, 'feature', '2026-01-01T00:00:00Z')]);
    rmSync(join(dir, 'download/.mutation-batch-progress'));
    const result = run(dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /\.mutation-batch-progress is missing from the progress of run 50/);
    assert.equal(result.output, null);
  });
});
