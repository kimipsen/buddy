import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Reads the workflow as text and splits it by job key (no YAML parser in the repo). Every assertion
// first asserts the job exists, then searches only that job's text, so "lacks X" cannot pass vacuously.
const workflowsDir = new URL('../../../../.github/workflows/', import.meta.url);
const WORKFLOW = readFileSync(fileURLToPath(new URL('mutation-testing.yml', workflowsDir)), 'utf8');
const FRONTEND_TESTS = readFileSync(
  fileURLToPath(new URL('frontend-tests.yml', workflowsDir)),
  'utf8',
);

/** Text of the job `name`: from its two-space key line to the next two-space key (or the end). */
function job(name) {
  const lines = WORKFLOW.split('\n');
  const jobsAt = lines.indexOf('jobs:');
  assert.ok(jobsAt >= 0, 'jobs: not found');
  const start = lines.findIndex((l, i) => i > jobsAt && l === `  ${name}:`);
  assert.ok(start >= 0, `job '${name}' not found`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** Text of the step whose `- name:` (or `- id:`) line matches `label`, inside a job's text. */
function step(jobText, label) {
  const lines = jobText.split('\n');
  const start = lines.findIndex((l) => /^ {6}- /.test(l) && l.includes(label));
  assert.ok(start >= 0, `step '${label}' not found`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {6}- /.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

const ifLine = (text) => (text.match(/^ {4,8}if: (.*)$/m) ?? [])[1] ?? '';

test('only frontend-merge and backend-issues may write issues; no other job may', () => {
  assert.match(job('frontend-merge'), /issues: write/);
  assert.match(job('backend-issues'), /issues: write/);
  for (const name of [
    'setup',
    'frontend',
    'backend',
    'backend-summary',
    'backend-instrumented-check',
  ]) {
    assert.doesNotMatch(job(name), /issues: write/, name);
  }
});

test('backend-issues runs after failed shards but not when cancelled, and never for a frontend-only run', () => {
  const text = job('backend-issues');
  const cond = ifLine(text.split('\n').slice(0, 8).join('\n'));
  assert.ok(cond.includes('!cancelled()'), cond);
  assert.ok(!cond.includes('always()'), 'always() would make the job run after a cancel');
  assert.ok(cond.includes("needs.setup.outputs.scope != 'frontend'"), cond);
  assert.ok(cond.includes("needs.backend.result != 'skipped'"), cond);
  assert.ok(cond.includes("needs.setup.outputs.backend_mode == 'batch'"), cond);
  assert.match(text, /needs: \[setup, backend\]/);
  assert.match(text, /actions: read/);
  assert.match(text, /contents: read/);
});

test('backend-issues downloads the shards, uploads the findings and updates issues only on the default branch', () => {
  const text = job('backend-issues');
  assert.match(step(text, 'Download shard results'), /has_results/);
  assert.match(step(text, 'Build findings list'), /node mutation\/issues\.mjs/);
  assert.match(step(text, 'Upload findings'), /name: backend-mutation-findings/);
  // The file a shortened issue body points at.
  assert.match(
    step(text, 'Build findings list'),
    /--out "\$RUNNER_TEMP\/backend-issues\/backend-mutation-findings\.md"/,
  );
  const update = step(text, 'Update backend findings issues');
  assert.ok(
    ifLine(update).includes('github.ref_name == github.event.repository.default_branch'),
    ifLine(update),
  );
  // Live from the first night (#431): no variable or other switch has to be set first.
  assert.doesNotMatch(update, /\bvars\./);
  assert.match(update, /DRY_RUN: \$\{\{ inputs\.dry_run \}\}/);
  assert.match(update, /MAX_CREATES: 25/);
  assert.match(update, /--plan-sync/);
  assert.match(update, /gh_retry\(\)/);
  assert.match(update, /sleep 2/);
  assert.match(update, /### Backend findings issues \(dry run, nothing was changed\)/);
  assert.ok(
    update.indexOf('--dry-run') < update.indexOf('gh issue create'),
    '--dry-run comes before any write',
  );
  assert.match(text, /<!-- mutation-scope: backend -->/);
});

test('backend-summary stays read-only and the frontend sync does not read the backend job', () => {
  assert.doesNotMatch(job('backend-summary'), /issues:/);
  assert.doesNotMatch(job('frontend-merge'), /backend-issues|backend-mutation-findings/);
});

test('a failing shard never cancels the others', () => {
  assert.match(job('frontend'), /fail-fast: false/);
});

test('frontend-merge runs after failures but not when cancelled, and never for a backend-only or failed setup', () => {
  const cond = ifLine(job('frontend-merge').split('\n').slice(0, 8).join('\n'));
  assert.ok(cond.includes('!cancelled()'), cond);
  assert.ok(!cond.includes('always()'), 'always() would make the merge run after a cancel');
  assert.ok(cond.includes("needs.frontend.result != 'skipped'"), cond);
  assert.ok(cond.includes("needs.setup.outputs.scope != 'backend'"), cond);
  assert.match(job('frontend-merge'), /needs: \[setup, frontend\]/);
});

test('stryker-progress is saved only by the merge job, behind the merge and stale_only gates', () => {
  assert.doesNotMatch(job('frontend'), /stryker-progress/);
  const merge = job('frontend-merge');
  assert.match(merge, /id: merge/);
  const save = step(merge, 'Save mutation progress');
  assert.match(save, /name: stryker-progress/);
  const cond = ifLine(save);
  assert.ok(cond.includes("steps.merge.outcome == 'success'"), cond);
  assert.match(save, /\.mutation-batch-lineage/);
  assert.ok(cond.includes("steps.merge.outputs.stale_only != 'true'"), cond);
});

test('the shard job gates slice export and upload on the restore and passes the base progress id', () => {
  const frontend = job('frontend');
  assert.match(frontend, /id: restore/);
  for (const label of ['Export slice', 'Upload slice']) {
    assert.ok(ifLine(step(frontend, label)).includes("steps.restore.outcome == 'success'"), label);
  }
  const exp = step(frontend, 'Export slice');
  assert.match(exp, /BASE_PROGRESS_ID: \$\{\{ steps\.restore\.outputs\.progress_id \}\}/);
  assert.match(exp, /--base-progress-id "\$BASE_PROGRESS_ID"/);
  assert.match(
    step(frontend, 'Upload slice'),
    /frontend-mutation-shard-\$\{\{ matrix\.shard \}\}-\$\{\{ needs\.setup\.outputs\.frontend_shard_count \}\}/,
  );
});

test('the shard job runs batches of 3 with its shard and a Stryker step timeout of 250', () => {
  const stryker = step(job('frontend'), 'Run StrykerJS in batches');
  assert.match(stryker, /timeout-minutes: 250/);
  assert.match(stryker, /--batch-size 3 /);
  assert.match(stryker, /--shard "\$SHARD" --shards "\$SHARDS"/);
  assert.match(stryker, /--max-minutes 230/);
});

test('the merge downloads slices with a token and passes the shard count, progress id, run id and lineage', () => {
  const merge = job('frontend-merge');
  assert.match(step(merge, 'Download slices'), /GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(
    step(merge, 'Download slices'),
    /mutation-download-slices\.sh "\$RUNNER_TEMP\/slices"/,
  );
  assert.doesNotMatch(step(merge, 'Download slices'), /\|\|/);
  assert.match(step(merge, 'Restore mutation progress'), /id: restore/);
  const m = step(merge, 'Merge slices');
  assert.match(m, /PROGRESS_ID: \$\{\{ steps\.restore\.outputs\.progress_id \}\}/);
  assert.match(m, /SHARD_COUNT: \$\{\{ needs\.setup\.outputs\.frontend_shard_count \}\}/);
  assert.match(m, /--shards "\$SHARD_COUNT"/);
  assert.match(m, /--progress-id "\$PROGRESS_ID"/);
  assert.match(m, /--current-run-id "\$GITHUB_RUN_ID"/);
  assert.match(m, /--lineage \.mutation-batch-lineage/);
});

test('frontend shard validation is gated on the scope', () => {
  const frontendStep = step(job('setup'), 'id: frontend');
  assert.match(frontendStep, /SCOPE: \$\{\{ steps\.scope\.outputs\.scope \}\}/);
  assert.match(frontendStep, /if \[ "\$SCOPE" != "backend" \]; then/);
  assert.match(frontendStep, /MUTATION_FRONTEND_SHARDS/);
  assert.match(job('setup'), /frontend_shards: \$\{\{ steps\.frontend\.outputs\.shards \}\}/);
});

test('frontend-tests.yml runs on changes to the mutation workflow, in both filters', () => {
  const entry = "      - '.github/workflows/mutation-testing.yml'";
  assert.equal(FRONTEND_TESTS.split(entry).length - 1, 2);
  const pr = FRONTEND_TESTS.slice(
    FRONTEND_TESTS.indexOf('pull_request:'),
    FRONTEND_TESTS.indexOf('push:'),
  );
  const push = FRONTEND_TESTS.slice(
    FRONTEND_TESTS.indexOf('push:'),
    FRONTEND_TESTS.indexOf('permissions:'),
  );
  assert.ok(pr.includes(entry));
  assert.ok(push.includes(entry));
});

test('the backend-issues shell loop has its own branch for every action type planSync can return', () => {
  const update = step(job('backend-issues'), 'Update backend findings issues');
  const caseAt = update.indexOf('case "$type" in');
  assert.ok(caseAt >= 0, 'case "$type" in not found');
  const block = update.slice(caseAt, update.indexOf('esac', caseAt));
  const labels = [...block.matchAll(/^ {14}([a-z+*]+)\)\s*$/gm)].map((m) => m[1]);
  // Hard-coded: mutation-issue.mjs documents these types in a comment above planSync but does not export them.
  for (const type of ['create', 'edit', 'reopen+edit', 'close', 'skip', 'defer']) {
    assert.ok(labels.includes(type), `no '${type})' branch; found: ${labels.join(', ')}`);
  }
  assert.ok(
    labels.indexOf('defer') < labels.indexOf('*'),
    'defer must not be left to the *) fallback',
  );
});
