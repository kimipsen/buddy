#!/usr/bin/env node
// Nightly backend mutation testing in batches with saved progress (#358).
//
// Works through the backend's mutable files one batch at a time (a batch is whole use-case folders of
// one feature, see lib/plan.mjs), inside a time budget, and records what it finished so the next run
// continues with the files that are still untested or changed. Stryker.NET has no incremental file
// like StrykerJS, so this CLI keeps its own: `.backend-mutation-progress` (path + fingerprint) and
// `backend-mutation-results.json` (counts and survivors per file), both in the current directory
// (run it from src/backend/buddy.IntegrationTests, like run-stryker.sh).
//
// Usage: node mutation/batch.mjs [--shard I --shards N] [--max-files N] [--max-minutes N]
//          [--max-batch-minutes N] [--min-batch-minutes N] [--concurrency N] [--rerun-changed] [--infra FILE]
//          [--status | --stale | --untested | --dry-run | --reset]
//   --shard/--shards   run only shard I of N (batches are spread over shards by size); default 1 of 1
//   --max-files        files per batch, default DEFAULT_MAX_FILES (lib/plan.mjs). To lower it for a
//                      night, change the constant there or pass the flag; docs/testing.md says the same.
//   --max-minutes      time budget (CI passes 230); a batch is only started when --min-batch-minutes
//                      (default 20) are left, and the Stryker child gets the rest as a hard timeout
//   --max-batch-minutes  hard limit of one batch, default floor(0.75 * --max-minutes), clamped to the
//                      deadline. It applies only when other batches wait behind this one in the queue
//                      (after the covered files are dropped) and at least --min-batch-minutes would be
//                      left for them. A batch that hits it is discarded (reason `batch-budget`, nothing
//                      saved) and the run goes on with the next batch. A batch that was cut off in an
//                      earlier run goes to the back of the queue and has no cap: see --cut-off-file.
//   --rerun-changed    also queue files whose fingerprint changed (the CI mode); without it a covered
//                      file stays covered until --reset
//   --infra FILE       KEY=value lines (mutation/infra.sh up writes them) exported to every Stryker run
//   --status/--stale/--untested/--dry-run/--reset   report or reset instead of testing
//   --cut-off-file     JSON list of the batch keys that the cap or the budget cut off and that have not
//                      finished since, the latest last; default .backend-mutation-cut-off.json. They run
//                      after the other batches, in this order, each with all the budget that is left, so
//                      one slow batch can't hold up the rest and still gets a full budget in the end.
//   --progress-file, --results-file, --reports-dir, --source-root, --test-root, --tools-json
//                      locations; the defaults are right for a run from buddy.IntegrationTests
// Environment: BATCH_STRYKER_RUNNER replaces run-stryker.sh (the tests use a stub),
//              BATCH_INFRA_CHECK / BATCH_INFRA_UP replace `infra.sh check` / `infra.sh up` (shell command
//              lines, used only with --infra; the tests use stubs),
//              BATCH_INSTRUMENTED_CHECK replaces `check-instrumented.sh --if-stale` (a shell command line, run
//              once before the first Stryker run; the tests use a stub),
//              BATCH_KILL_GRACE_MS is the time between SIGTERM and SIGKILL for a stopped run (5000).
// Instrumented-assembly check (#366): a real run (not --dry-run, --status and the like) with files to test
// first runs mutation/check-instrumented.sh --if-stale once, on the --infra containers when given. The
// whole suite must pass on the instrumented assembly with no mutant active, else a Marten query that
// Stryker breaks would show up as thousands of false kills. A failing check exits 1 before anything is
// written (no batch, no results, no progress). The --max-minutes clock starts after the check, and the
// child run-stryker.sh runs get STRYKER_SKIP_INSTRUMENTED_CHECK=1 so none of them repeats it. With that
// variable already set to 1, batch.mjs skips the check too (the nightly shards: a job before them ran it).
// Exit: 0 done, or stopped by the budget or a batch cap after at least one batch finished; 1 a batch
// failed, a re-check failed, the infrastructure was unhealthy, or a batch was cut off by the shard
// budget (`deadline`) or its cap (`batch-budget`) and no batch finished in this run (nothing was saved,
// so the same would repeat; lower --max-files or --max-batch-minutes); 143 SIGTERM (a cancelled run,
// also during the check). Batches finished before that are on disk. batch-run.json keeps its shape;
// `discarded` is the last discard reason ('batch-budget', 'deadline' or 'sigterm'; sigterm wins).
// With GITHUB_ACTIONS=true a cut-off also prints a ::warning:: line.
//
// Findings of the real-run spike (CreateChild, Stryker.NET 5.2.0, 2026-12-29), which the code below relies on:
//  - Report location: with `-O <dir>` on the command line Stryker writes `<dir>/reports/mutation-report.json`
//    (and `.html`). `output-path` is NOT accepted in the config file, so scoped-config.mjs has no
//    --output flag; the output directory is only ever passed as `-O`.
//  - Spans: `--mutate "<file>{a..b}{c..d}"` takes character offsets into the file text (0-based, end
//    exclusive), computed from the report's `source` and the mutants' 1-based line/column locations.
//    Verified on the real run: the survivor span run over the three CreateChild survivors (one Survived
//    in the Endpoint, two NoCoverage in the Handler, 1440..1474, 1036..1093 and 1663..1728) listed
//    "1 total mutants will be tested" and reported exactly those mutants (same status). The first run took
//    5 min 1 s for 12 mutants at concurrency 2 with the shared infra; the span run about 40 s.
//    The trimmed first report is mutation/fixtures/createchild-report.json (produced by
//    `node ../../../.claude/skills/mutation-fix-backend/scoped-config.mjs --out cfg.json --concurrency 2
//    --test-filter 'FullyQualifiedName~buddy.IntegrationTests.Features.Guardians.CreateChild.'
//    'Features/Guardians/CreateChild/**/*.cs'`, then `./run-stryker.sh -f cfg.json -O out` against infra.sh up,
//    keeping only files with mutants and the fields results.mjs reads; paths rewritten to /proj).
//  - Run guard: run-stryker.sh works per batch when STRYKER_LOG points into the batch's directory.
//  If spans stop working in a later Stryker, the re-check falls back by itself (see `recheck`): the
//  files whose survivors the span run did not report are re-run whole, and only the earlier
//  survivors take the new status (decision 4 of the plan).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classifyFiles, pruneProgress, readCutOff, readProgress, recordBatch, writeCutOff, writeProgress } from './lib/progress.mjs';
import { DEFAULT_MAX_FILES, assignShards, describeBatch, planAll } from './lib/plan.mjs';
import { dropMissing, keepSpanKills, mergeRecheck, mergeResults, openSurvivors, readResults, reduceRecheck, reduceReport, unsettledSurvivors, writeResults } from './lib/results.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SCOPED_CONFIG = resolve(here, '../../../../.claude/skills/mutation-fix-backend/scoped-config.mjs');
const REPORT_REL = join('reports', 'mutation-report.json');
/** Far above the check's normal time (15 to 25 minutes): only stops one that hangs. */
const CHECK_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const TAIL_LINES = 20;
/** run-stryker.sh's exit code for a run that found no mutants to test in its scope. */
const NO_MUTANTS = 3;

// ---------------------------------------------------------------------------------------------
// arguments

const VALUE_FLAGS = [
  'shard', 'shards', 'max-files', 'max-minutes', 'max-batch-minutes', 'min-batch-minutes', 'concurrency', 'infra',
  'progress-file', 'cut-off-file', 'results-file', 'reports-dir', 'source-root', 'test-root', 'tools-json',
];
const BOOL_FLAGS = ['rerun-changed', 'status', 'stale', 'untested', 'dry-run', 'reset'];

const positiveNumber = (name, value) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} must be a positive number, got "${value}"`);
  return n;
};

const positive = (name, value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer, got "${value}"`);
  return n;
};

/** Parses argv (without node and script) into options. Throws on an unknown or malformed flag. */
export function parseArgs(argv, cwd = process.cwd()) {
  const raw = {};
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--')) throw new Error(`unexpected argument "${argv[i]}"`);
    if (BOOL_FLAGS.includes(name)) raw[name] = true;
    else if (VALUE_FLAGS.includes(name)) {
      if (argv[i + 1] === undefined) throw new Error(`--${name} needs a value`);
      raw[name] = argv[++i];
    } else throw new Error(`unknown flag --${name}`);
  }
  const modes = ['status', 'stale', 'untested', 'dry-run', 'reset'].filter((m) => raw[m]);
  if (modes.length > 1) throw new Error(`choose one of --${modes.join(', --')}`);
  const shards = raw.shards ? positive('shards', raw.shards) : 1;
  const shard = raw.shard ? positive('shard', raw.shard) : 1;
  if (shard > shards) throw new Error(`--shard ${shard} is outside 1..${shards}`);
  const testRoot = resolve(cwd, raw['test-root'] ?? '.');
  const maxMinutes = raw['max-minutes'] ? positiveNumber('max-minutes', raw['max-minutes']) : 230;
  // a cap above the budget means no extra cap: the batch is cut off by the deadline first
  const maxBatchMinutes = Math.min(raw['max-batch-minutes'] ? positiveNumber('max-batch-minutes', raw['max-batch-minutes']) : Math.floor(0.75 * maxMinutes), maxMinutes);
  return {
    mode: modes[0] ?? 'run',
    shard,
    shards,
    maxFiles: raw['max-files'] ? positive('max-files', raw['max-files']) : DEFAULT_MAX_FILES,
    maxMinutes,
    maxBatchMinutes,
    minBatchMinutes: raw['min-batch-minutes'] ? positiveNumber('min-batch-minutes', raw['min-batch-minutes']) : 20,
    concurrency: raw.concurrency ? positive('concurrency', raw.concurrency) : Math.min(availableParallelism(), 4),
    rerunChanged: Boolean(raw['rerun-changed']),
    infra: raw.infra ? resolve(cwd, raw.infra) : undefined,
    testRoot,
    sourceRoot: resolve(cwd, raw['source-root'] ?? join(testRoot, '../buddy')),
    toolsJson: resolve(cwd, raw['tools-json'] ?? join(testRoot, '../dotnet-tools.json')),
    progressFile: resolve(cwd, raw['progress-file'] ?? join(testRoot, '.backend-mutation-progress')),
    cutOffFile: resolve(cwd, raw['cut-off-file'] ?? join(testRoot, '.backend-mutation-cut-off.json')),
    resultsFile: resolve(cwd, raw['results-file'] ?? join(testRoot, 'backend-mutation-results.json')),
    reportsDir: resolve(cwd, raw['reports-dir'] ?? join(here, 'reports')),
  };
}

// ---------------------------------------------------------------------------------------------
// spans for the survivor re-check

/** 0-based character offset of a 1-based line/column position in `source` (lines split at LF). */
export function offsetOf(source, { line, column }) {
  const lines = String(source).split('\n');
  let offset = 0;
  for (let l = 0; l < line - 1; l++) offset += (lines[l]?.length ?? 0) + 1;
  return offset + column - 1;
}

/** `{start..end}` span (end exclusive) of a Stryker mutant location. */
export function spanOf(source, location) {
  return `{${offsetOf(source, location.start)}..${offsetOf(source, location.end)}}`;
}

/** The `--mutate` pattern that re-tests only the given survivors of one file. */
export function spanPattern(path, source, locations) {
  const spans = [...new Set(locations.map((loc) => spanOf(source, loc)))];
  return `${path}${spans.join('')}`;
}

/** Locations (from the report) of the survivors a results entry still lists as open. */
function survivorLocations(reportFile, entry) {
  const open = openSurvivors(entry);
  return (reportFile?.mutants ?? [])
    .filter((m) => m.location && open.some((s) => s.line === m.location.start.line && s.mutator === m.mutatorName && s.replacement === (m.replacement ?? '')))
    .filter((m) => m.status === 'Survived' || m.status === 'NoCoverage')
    .map((m) => m.location);
}

// ---------------------------------------------------------------------------------------------
// running Stryker

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function groupAlive(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** Stops a process group: SIGTERM, then SIGKILL after the grace period; waits until it is gone. */
export async function killGroup(pid, graceMs = Number(process.env.BATCH_KILL_GRACE_MS ?? 5000)) {
  const send = (sig) => {
    try {
      process.kill(-pid, sig);
    } catch {
      /* already gone */
    }
  };
  send('SIGTERM');
  const until = Date.now() + graceMs;
  while (groupAlive(pid) && Date.now() < until) await sleep(50);
  if (groupAlive(pid)) send('SIGKILL');
  const hard = Date.now() + 10000;
  while (groupAlive(pid) && Date.now() < hard) await sleep(50);
}

/**
 * Runs the Stryker wrapper in its own process group and resolves with
 * { code, discarded: null | 'deadline' | 'sigterm', tail } (the caller renames a `deadline` that was
 * a batch cap to `batch-budget`). The group is killed at `timeoutMs`
 * or when `signal` aborts; either way the run is `discarded`.
 */
export function runChild(command, args, { cwd, env, timeoutMs, signal, out = process.stdout }) {
  return new Promise((resolvePromise) => {
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const tail = [];
    let partial = '';
    const take = (chunk) => {
      out.write(chunk);
      partial += chunk.toString();
      const lines = partial.split('\n');
      partial = lines.pop();
      for (const l of lines) {
        tail.push(l);
        if (tail.length > TAIL_LINES) tail.shift();
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    let discarded = null;
    let settled = false;
    const stop = async (why) => {
      if (discarded || settled) return;
      discarded = why;
      await killGroup(child.pid);
    };
    const timer = setTimeout(() => void stop('deadline'), Math.max(timeoutMs, 0));
    const onAbort = () => void stop('sigterm');
    if (signal?.aborted) onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const finish = async (code) => {
      if (settled) return;
      // the wrapper may be gone while a grandchild still runs: a finished run leaves no group behind
      if (child.pid && groupAlive(child.pid)) await killGroup(child.pid, 0);
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (partial) tail.push(partial);
      resolvePromise({ code, discarded, tail: tail.slice(-TAIL_LINES) });
    };
    child.on('error', (err) => {
      tail.push(String(err.message));
      void finish(127);
    });
    child.on('close', (code) => void finish(code ?? 1));
  });
}

/** Loads the `KEY=value` lines of an infra env file into an environment object. */
export function readEnvFile(file) {
  const env = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0 && !line.startsWith('#')) env[line.slice(0, at)] = line.slice(at + 1);
  }
  return env;
}

/** The `coverage-analysis` of a generated Stryker config file; `off` when the key is missing. */
export function readCoverage(cfgFile) {
  const mode = JSON.parse(readFileSync(cfgFile, 'utf8'))['stryker-config']?.['coverage-analysis'];
  return typeof mode === 'string' && mode ? mode : 'off';
}

function writeScopedConfig({ testRoot, out, concurrency, filter, patterns }) {
  const args = [SCOPED_CONFIG, '--out', out, '--concurrency', String(concurrency), '--test-filter', filter, ...patterns];
  const r = spawnSync(process.execPath, args, { cwd: testRoot, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`scoped-config.mjs failed: ${(r.stderr || r.stdout).trim()}`);
}

// ---------------------------------------------------------------------------------------------
// the run

const stamp = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, '0');
const minutes = (ms) => Math.round((ms / 60000) * 10) / 10;

function sumCounts(entries) {
  const total = {};
  for (const e of Object.values(entries)) for (const [k, v] of Object.entries(e.counts)) total[k] = (total[k] ?? 0) + v;
  return total;
}

function loadState(opts) {
  const plan = planAll({ sourceRoot: opts.sourceRoot, testRoot: opts.testRoot, toolsJson: opts.toolsJson, maxFiles: opts.maxFiles });
  const paths = plan.files.map((f) => f.path);
  const progress = pruneProgress(readProgress(opts.progressFile), paths);
  const results = dropMissing(readResults(opts.resultsFile), paths);
  return { plan, paths, progress, results };
}

/**
 * Runs the CLI. `log` receives the report lines. Returns { exitCode, batches, failed, discarded,
 * skipped, files } where `batches` has one row per finished, failed or discarded batch.
 */
export async function run(argv, { cwd = process.cwd(), env = process.env, log = console.log, signal, out = process.stdout } = {}) {
  const opts = parseArgs(argv, cwd);
  const startedAt = Date.now();
  let deadline = startedAt + opts.maxMinutes * 60000;
  const state = loadState(opts);
  const { plan, paths } = state;
  let { progress, results } = state;

  if (opts.mode === 'reset') {
    for (const f of [opts.progressFile, opts.cutOffFile, opts.resultsFile]) rmSync(f, { force: true });
    log('progress and results removed; the next run tests everything');
    return { exitCode: 0, batches: [], failed: [], discarded: null, skipped: 0, files: 0 };
  }

  const sorted = classifyFiles(plan.files, progress, { results, rerunChanged: opts.rerunChanged });
  if (opts.mode === 'status') {
    log(`files: ${plan.files.length}, covered: ${sorted.covered.length}, stale: ${sorted.stale.length}, untested: ${sorted.untested.length}, batches: ${plan.batches.length}`);
    return { exitCode: 0, batches: [], failed: [], discarded: null, skipped: 0, files: plan.files.length };
  }
  if (opts.mode === 'stale' || opts.mode === 'untested') {
    for (const f of sorted[opts.mode]) log(f.path);
    return { exitCode: 0, batches: [], failed: [], discarded: null, skipped: 0, files: plan.files.length };
  }

  const due = new Set(sorted.due.map((f) => f.path));
  const fingerprintOf = new Map(plan.files.map((f) => [f.path, f.fingerprint]));
  const shard = assignShards(plan.batches, opts.shards)[opts.shard - 1];
  const dueBatches = shard.batches
    .map((b) => ({ ...b, files: b.files.filter((f) => due.has(f)) }))
    .filter((b) => b.files.length);
  // batches cut off earlier run last, the latest one at the very end; keys with nothing due are dropped
  let cutOffKeys = readCutOff(opts.cutOffFile).filter((key) => dueBatches.some((b) => b.key === key));
  const retries = new Set(cutOffKeys);
  const queue = [...dueBatches.filter((b) => !retries.has(b.key)), ...cutOffKeys.map((key) => dueBatches.find((b) => b.key === key))];
  log(`shard ${opts.shard}/${opts.shards}: ${shard.batches.length} batch(es), ${queue.length} with files to test (${queue.reduce((n, b) => n + b.files.length, 0)} file(s)); ${plan.files.length} mutable file(s) in all`);

  if (opts.mode === 'dry-run') {
    for (const b of queue) for (const line of describeBatch(b, plan.selections, plan.rechecks).lines) log(line);
    log(`dry run: nothing tested; ${sorted.covered.length} covered, ${sorted.stale.length} stale, ${sorted.untested.length} untested`);
    return { exitCode: 0, batches: [], failed: [], discarded: null, skipped: queue.length, files: plan.files.length };
  }

  let infraEnv = opts.infra ? readEnvFile(opts.infra) : {};
  const runner = env.BATCH_STRYKER_RUNNER ?? join(opts.testRoot, 'run-stryker.sh');
  let childEnv = { ...env, ...infraEnv };
  const rows = [];
  let discarded = null;
  let exitCode = 0;
  let index = 0;
  let limitAt = deadline;

  // Shared-infrastructure health (--infra only): a dead Keycloak or Postgres turns every later mutant into
  // a false "Killed", so a batch is only trusted when the check passes after its last run. Every batch but
  // the first gets fresh containers: killed test processes leave their realm and database behind, and
  // Keycloak's memory grows with every realm.
  const shell = (command) => spawnSync(command, { shell: true, cwd: opts.testRoot, env: childEnv, stdio: 'inherit' }).status === 0;
  const infraScript = (cmd) => `bash '${join(here, 'infra.sh')}' ${cmd} --env-file '${opts.infra}'`;
  const infraCheck = () => !opts.infra || shell(env.BATCH_INFRA_CHECK ?? infraScript('check'));
  const infraUp = () => {
    if (!shell(env.BATCH_INFRA_UP ?? infraScript(`up --concurrency ${opts.concurrency}`))) return false;
    infraEnv = readEnvFile(opts.infra);
    childEnv = { ...env, ...infraEnv };
    return true;
  };

  // Instrumented-assembly check, once, before anything is written or started. It needs healthy shared
  // containers when --infra is given, so those are checked (and restarted once) first. Skipped when the
  // caller already ran it: the nightly workflow checks once, in the job that every shard waits for.
  if (queue.length && env.STRYKER_SKIP_INSTRUMENTED_CHECK !== '1') {
    if (opts.infra && !infraCheck() && !(infraUp() && infraCheck())) {
      log('shared infrastructure is unhealthy before the instrumented-assembly check; stopping this shard');
      return { exitCode: 1, batches: [], failed: [], discarded: null, skipped: queue.length, files: plan.files.length };
    }
    const checkEnv = { ...childEnv, ...(opts.infra ? { INFRA_ENV_FILE: opts.infra } : {}) };
    const checkCommand = env.BATCH_INSTRUMENTED_CHECK ?? `bash '${join(here, 'check-instrumented.sh')}' --if-stale`;
    log('instrumented-assembly check (the whole suite on the instrumented assembly, no mutant active) ...');
    // not spawnSync: that blocks the event loop, so a SIGTERM would only be noticed after the check
    const checked = await runChild('bash', ['-c', checkCommand], { cwd: opts.testRoot, env: checkEnv, timeoutMs: CHECK_TIMEOUT_MS, signal, out });
    if (checked.discarded === 'sigterm') {
      log('cancelled during the instrumented-assembly check; no batch was started and nothing was written');
      return { exitCode: 143, batches: [], failed: [], discarded: 'sigterm', skipped: queue.length, files: plan.files.length };
    }
    if (checked.code !== 0 || checked.discarded) {
      log(`the instrumented-assembly check failed (${checked.discarded ?? `status ${checked.code}`}); no batch was started and nothing was written`);
      return { exitCode: 1, batches: [], failed: [], discarded: null, skipped: queue.length, files: plan.files.length };
    }
    // the budget is for batches: the check does not use it up
    deadline = Date.now() + opts.maxMinutes * 60000;
  }

  // prune what is gone (renamed, deleted) from both files on every real start
  writeProgress(opts.progressFile, progress);
  writeResults(opts.resultsFile, results);

  /** One Stryker run. Returns { report } or { failure } or { discarded }. */
  const strykerRun = async (dir, patterns, filter, label) => {
    mkdirSync(dir, { recursive: true });
    const cfg = join(dir, 'stryker-config.json');
    writeScopedConfig({ testRoot: opts.testRoot, out: cfg, concurrency: opts.concurrency, filter, patterns });
    // the mode Stryker will use is whatever the generated config says; a config without the key is
    // unknown and read as `off` (every mutant is tested, so NoCoverage is exact)
    const coverage = readCoverage(cfg);
    label = `${label} [coverage ${coverage}]`;
    const remaining = limitAt - Date.now();
    const res = await runChild(runner, ['-f', cfg, '-O', dir], {
      cwd: opts.testRoot,
      env: { ...childEnv, STRYKER_LOG: join(dir, 'stryker.log'), STRYKER_SKIP_INSTRUMENTED_CHECK: '1' },
      timeoutMs: remaining,
      signal,
      out,
    });
    if (res.discarded) return { discarded: res.discarded === 'deadline' && limitAt < deadline ? 'batch-budget' : res.discarded, tail: res.tail, coverage };
    const reportFile = join(dir, REPORT_REL);
    if (res.code === NO_MUTANTS && !existsSync(reportFile)) return { report: { files: {} }, tail: res.tail, coverage };
    if (res.code !== 0 && res.code !== NO_MUTANTS) return { failure: `${label} exited with status ${res.code}`, tail: res.tail, coverage };
    if (!existsSync(reportFile)) return { failure: `${label} wrote no report at ${reportFile}`, tail: res.tail, coverage };
    try {
      return { report: JSON.parse(readFileSync(reportFile, 'utf8')), tail: res.tail, coverage };
    } catch (err) {
      return { failure: `${label} report is not valid JSON: ${err.message}`, tail: res.tail, coverage };
    }
  };

  for (const batch of queue) {
    if (signal?.aborted) {
      discarded = 'sigterm';
      break;
    }
    const left = deadline - Date.now();
    if (left < opts.minBatchMinutes * 60000) {
      log(`budget: ${minutes(left)} min left, fewer than --min-batch-minutes ${opts.minBatchMinutes}; stopping before ${batch.key}`);
      break;
    }
    const healthy = index === 0 || !opts.infra ? infraCheck() : infraUp() && infraCheck();
    if (!healthy) {
      log(`shared infrastructure is unhealthy before ${batch.key}; restarting it once`);
      if (!infraUp() || !infraCheck()) {
        log(`shared infrastructure is still unhealthy; stopping this shard before ${batch.key}`);
        exitCode = 1;
        break;
      }
    }
    index++;
    const dir = join(opts.reportsDir, `batch-${pad(index)}`);
    rmSync(dir, { recursive: true, force: true });
    const desc = describeBatch(batch, plan.selections, plan.rechecks);
    for (const line of desc.lines) log(line);
    const began = Date.now();
    // infra restart time above is not charged to the cap; no cap when the time it frees is too short to use
    const capAt = began + opts.maxBatchMinutes * 60000;
    const capped = batch !== queue.at(-1) && !retries.has(batch.key) && deadline - capAt >= opts.minBatchMinutes * 60000;
    limitAt = capped ? capAt : deadline;
    const row = { key: batch.key, dir, files: batch.files.length, minutes: 0, status: 'finished', reason: '', tail: [], counts: null, recheck: null, recheckInconclusive: 0, coverage: { first: null, recheck: null } };
    rows.push(row);

    const settle = (patch) => {
      Object.assign(row, patch, { minutes: minutes(Date.now() - began) });
    };
    // sigterm stays authoritative: a later batch-budget discard never replaces it
    const discard = (res) => {
      settle({ status: 'discarded', reason: res.discarded, tail: res.tail });
      if (discarded !== 'sigterm') discarded = res.discarded;
      if (res.discarded === 'batch-budget' || res.discarded === 'deadline') {
        cutOffKeys = [...cutOffKeys.filter((key) => key !== batch.key), batch.key];
        writeCutOff(opts.cutOffFile, cutOffKeys);
        const line = `batch ${batch.key} (${batch.files.length} file(s)) was cut off by ${res.discarded === 'batch-budget' ? `its cap (--max-batch-minutes ${opts.maxBatchMinutes}); it is tried again in the next run, after the other batches` : `the time budget (${opts.maxMinutes} min)`}`;
        log(line);
        if (env.GITHUB_ACTIONS === 'true') log(`::warning::${line}`);
      }
    };
    const patterns = batch.files;
    const first = await strykerRun(dir, patterns, desc.filter, `batch ${batch.key}`);
    if (first.discarded) {
      discard(first);
      if (first.discarded === 'batch-budget') continue;
      break;
    }
    if (first.failure) {
      settle({ status: 'failed', reason: first.failure, tail: first.tail });
      exitCode = 1;
      log(`batch ${batch.key} failed: ${first.failure}; skipped for the rest of this run`);
      continue;
    }

    const files = batch.files.map((path) => ({ path, fingerprint: fingerprintOf.get(path) }));
    row.coverage.first = first.coverage;
    let entries = reduceReport(first.report, files, stamp(), first.coverage);

    if (desc.needsRecheck && Object.values(entries).some((e) => openSurvivors(e).length)) {
      const by = desc.recheckFilter === '' ? 'suite' : 'feature';
      const rechecked = await recheck({ batch, entries, report: first.report, desc, by, dir, strykerRun, files });
      if (rechecked.discarded) {
        discard(rechecked);
        if (rechecked.discarded === 'batch-budget') continue;
        break;
      }
      if (rechecked.failure) {
        settle({ status: 'failed', reason: rechecked.failure, tail: rechecked.tail });
        exitCode = 1;
        log(`batch ${batch.key} failed in its re-check: ${rechecked.failure}; skipped for the rest of this run`);
        continue;
      }
      entries = rechecked.entries;
      row.recheck = rechecked.note;
      row.recheckInconclusive = rechecked.inconclusive;
      row.coverage.recheck = rechecked.coverage;
    } else {
      row.recheck = desc.needsRecheck ? 'no survivors to re-check' : 'skipped: first-pass filter equals the re-check filter';
    }

    if (!infraCheck()) {
      settle({ status: 'failed', reason: 'shared infrastructure unhealthy after the run' });
      exitCode = 1;
      log(`batch ${batch.key} discarded: shared infrastructure unhealthy after the run; stopping this shard`);
      break;
    }

    // finished: results first, then progress; each write is atomic, so a kill between the two only
    // makes the next run test these files again
    results = mergeResults(results, entries);
    writeResults(opts.resultsFile, results);
    progress = recordBatch(progress, files);
    writeProgress(opts.progressFile, progress);
    if (cutOffKeys.includes(batch.key)) {
      cutOffKeys = cutOffKeys.filter((key) => key !== batch.key);
      writeCutOff(opts.cutOffFile, cutOffKeys);
    }
    settle({ counts: sumCounts(entries) });
    log(`batch ${batch.key} done in ${row.minutes} min: ${JSON.stringify(row.counts)}; re-check: ${row.recheck}`);
  }

  const failed = rows.filter((r) => r.status === 'failed');
  const discardedRows = rows.filter((r) => r.status === 'discarded');
  const cutOff = discardedRows.find((r) => r.reason === 'deadline' || r.reason === 'batch-budget');
  const saved = rows.some((r) => r.status === 'finished');
  if (cutOff && !saved && exitCode === 0 && discarded !== 'sigterm') {
    exitCode = 1;
    const viaCap = discardedRows.some((r) => r.reason === 'batch-budget');
    log(`no batch finished: ${cutOff.key} (${cutOff.files} file(s)) was cut off by the ${viaCap ? 'batch cap' : 'time budget'} and nothing was saved tonight; ${cutOff.files > 1 ? 'lower --max-files to split it into smaller batches' : 'the file alone needs more than the budget'}${viaCap ? ' or raise --max-batch-minutes' : ''}`);
  }
  if (discarded === 'sigterm') exitCode = 143;
  const skipped = queue.length - rows.filter((r) => r.status === 'finished').length - failed.length - discardedRows.length;
  mkdirSync(opts.reportsDir, { recursive: true });
  const summary = { shard: opts.shard, shards: opts.shards, finishedAt: stamp(), exitCode, discarded, skipped, batches: rows };
  writeFileSync(join(opts.reportsDir, 'batch-run.json'), `${JSON.stringify(summary, null, 2)}\n`);
  for (const r of rows.filter((x) => x.status !== 'finished')) {
    log(`${r.status.toUpperCase()} ${r.key}: ${r.reason}`);
    for (const line of r.tail) log(`  | ${line}`);
  }
  const notVerified = rows.reduce((n, r) => n + (r.counts?.notVerified ?? 0), 0);
  const inconclusive = rows.reduce((n, r) => n + r.recheckInconclusive, 0);
  log(`done: ${rows.filter((r) => r.status === 'finished').length} batch(es) finished, ${failed.length} failed, ${discardedRows.length ? `${discardedRows.length} discarded (${[...new Set(discardedRows.map((r) => r.reason))].join(', ')}), ` : ''}${Math.max(skipped, 0)} not started, ${minutes(Date.now() - startedAt)} min${notVerified > 0 ? `, ${notVerified} not verified` : ''}${inconclusive > 0 ? `, ${inconclusive} re-check inconclusive` : ''}`);
  return { exitCode, batches: rows, failed, discarded, skipped, files: plan.files.length };
}

/**
 * Second check of a batch's survivors against the wider filter. First the exact spans of the
 * survivors; a file whose survivors the span run did not settle (spans did not work as documented)
 * is re-run whole and only its earlier survivors take the new status.
 */
async function recheck({ batch, entries, report, desc, by, dir, strykerRun, files }) {
  const reportBySuffix = (path) => Object.entries(report.files ?? {}).find(([k]) => k.replaceAll('\\', '/').endsWith(`/${path}`) || k === path)?.[1];
  const withSurvivors = batch.files.filter((p) => openSurvivors(entries[p]).length);
  const patterns = [];
  for (const p of withSurvivors) {
    const reportFile = reportBySuffix(p);
    const locations = survivorLocations(reportFile, entries[p]);
    patterns.push(locations.length ? spanPattern(p, reportFile.source, locations) : p);
  }
  const attempt = await strykerRun(join(dir, 'recheck'), patterns, desc.recheckFilter, `re-check of ${batch.key}`);
  if (attempt.discarded || attempt.failure) return attempt;

  let coverage = attempt.coverage;
  const again = reduceRecheck(attempt.report, files, stamp(), attempt.coverage);
  const unsettled = withSurvivors.filter((p) => unsettledSurvivors(entries[p], again[p]).length);
  let note = `${withSurvivors.length} file(s) by spans`;
  if (unsettled.length) {
    const whole = await strykerRun(join(dir, 'recheck-whole'), unsettled, desc.recheckFilter, `whole-file re-check of ${batch.key}`);
    if (whole.discarded || whole.failure) return whole;
    coverage = whole.coverage;
    const wholeEntries = reduceRecheck(whole.report, files, stamp(), whole.coverage);
    for (const p of unsettled) again[p] = keepSpanKills(again[p], wholeEntries[p]);
    const still = unsettled.filter((p) => unsettledSurvivors(entries[p], again[p]).length).length;
    note = `${withSurvivors.length - unsettled.length} file(s) by spans, ${unsettled.length} whole (spans did not settle them)${still ? `, ${still} not settled at all` : ''}`;
  }
  // keep only the re-run files' view; files with no open survivors have nothing to settle
  // a first-pass survivor a perTest re-check reports as NoCoverage proves nothing: it stays a survivor
  const inconclusive = withSurvivors.reduce(
    (n, p) => n + openSurvivors(entries[p]).filter((s) => (again[p]?.unverified ?? []).some((u) => u.line === s.line && u.mutator === s.mutator && u.original === s.original && u.replacement === s.replacement)).length,
    0,
  );
  return { entries: mergeRecheck(entries, again, by), note, tail: attempt.tail, coverage, inconclusive };
}

// ---------------------------------------------------------------------------------------------

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const controller = new AbortController();
  process.on('SIGTERM', () => controller.abort());
  process.on('SIGINT', () => controller.abort());
  run(process.argv.slice(2), { signal: controller.signal })
    .then((r) => process.exit(r.exitCode))
    .catch((err) => {
      console.error(`batch.mjs: ${err.message}`);
      process.exit(2);
    });
}
