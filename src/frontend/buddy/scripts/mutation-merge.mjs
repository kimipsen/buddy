// Slice export and merge for the sharded nightly frontend mutation run.
//
// Every test job tests its own share of the files and uploads a small slice
// (reports/mutation-shard.json) with only the results of the files it tested.
// The merge job restores the shared progress and applies the slices to it.
//
// CLI:
//   node scripts/mutation-merge.mjs export --tested FILE --report FILE
//        --shard N --shards M [--base-run-id ID] --out FILE
//   node scripts/mutation-merge.mjs merge --report FILE --progress FILE
//        --fingerprints FILE --shards M [--progress-run-id P] [--current-run-id C]
//        --slices DIR [--slices DIR ...]
//
// `merge` also writes `stale_only=true|false` to $GITHUB_OUTPUT and, when every
// slice was dropped by the late re-run guard, a line to $GITHUB_STEP_SUMMARY.

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SLICE_VERSION = 1;
export const SLICE_FILE_NAME = 'mutation-shard.json';
export const ALL_STALE_SUMMARY = 'Mutation merge: all slices skipped as stale (late re-run guard).';

/** Trimmed string form of a run id; `undefined`/`null` count as empty. */
const norm = (value) => String(value ?? '').trim();

/** Code-unit comparison, so the order does not depend on the locale. */
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Late re-run guard. A slice is stale when the progress it was computed from
 * (`baseRunId`, B) is not the progress the merge now holds (`progressRunId`, P),
 * unless P is this run's own saved progress (`currentRunId`, C), which means
 * this is a re-run within the night. Both ids empty (the first run ever) count
 * as equal; an empty B with a set P is stale.
 *
 * @param {{ baseRunId?: unknown, progressRunId?: unknown, currentRunId?: unknown }} ids
 * @returns {boolean}
 */
export function sliceIsStale({ baseRunId, progressRunId, currentRunId }) {
  const b = norm(baseRunId);
  const p = norm(progressRunId);
  const c = norm(currentRunId);
  if (p === b) return false;
  if (c !== '' && p === c) return false;
  return true;
}

/**
 * Parses `path fingerprint` lines (the tested list written by mutation-batch.sh).
 * Lines without a fingerprint are ignored; a later line for a path wins.
 *
 * @param {string} text
 * @returns {Map<string, string>}
 */
export function parseTested(text) {
  const tested = new Map();
  for (const line of text.split(/\r?\n/)) {
    const [path, fingerprint] = line.trim().split(/\s+/);
    if (path && fingerprint) tested.set(path, fingerprint);
  }
  return tested;
}

/**
 * Builds the slice of one test job: only the tested files, each with the
 * fingerprint it was tested at and its report entry (`null` when the report has
 * none, e.g. a file without mutants).
 *
 * @param {{ tested: Map<string, string>, report: { files?: Record<string, unknown> } | null,
 *           shard: number, shards: number, baseRunId?: unknown }} input
 */
export function buildSlice({ tested, report, shard, shards, baseRunId }) {
  const reportFiles = isPlainObject(report?.files) ? report.files : {};
  const files = {};
  for (const path of [...tested.keys()].sort(compareText)) {
    files[path] = {
      fingerprint: tested.get(path),
      results: Object.hasOwn(reportFiles, path) ? reportFiles[path] : null,
    };
  }
  return { version: SLICE_VERSION, shard, shards, baseRunId: String(baseRunId ?? ''), files };
}

/**
 * Validates a parsed slice; returns a reason when it cannot be used.
 *
 * @param {unknown} slice
 * @param {number} expectedShards
 * @returns {string | null}
 */
function sliceProblem(slice, expectedShards) {
  if (!isPlainObject(slice)) return 'not a JSON object';
  if (slice.version !== SLICE_VERSION)
    return `unsupported version ${JSON.stringify(slice.version)}`;
  if (!Number.isInteger(slice.shards) || slice.shards !== expectedShards) {
    return `made for ${JSON.stringify(slice.shards)} shard(s), expected ${expectedShards}`;
  }
  if (!Number.isInteger(slice.shard) || slice.shard < 1 || slice.shard > expectedShards) {
    return `invalid shard number ${JSON.stringify(slice.shard)}`;
  }
  if (!isPlainObject(slice.files)) return 'no files object';
  return null;
}

/**
 * Applies slices to the restored report, progress and fingerprints.
 *
 * Pure: returns the new contents and the log lines, writes nothing. `report`
 * and `fingerprints` are mutated copies' owners' responsibility: they are
 * deep-cloned here, so the inputs stay untouched.
 *
 * @param {{
 *   report: { files: Record<string, unknown> },
 *   progressText: string,
 *   fingerprints: Record<string, string>,
 *   slices: { source: string, slice: unknown }[],
 *   shards: number,
 *   progressRunId?: unknown,
 *   currentRunId?: unknown,
 * }} input
 */
export function mergeSlices({
  report,
  progressText,
  fingerprints,
  slices,
  shards,
  progressRunId,
  currentRunId,
}) {
  const warnings = [];
  const merged = structuredClone(report);
  const prints = { ...fingerprints };
  const progressLines = progressText.split(/\r?\n/).filter((line) => line.trim() !== '');

  // 1. Keep the slices that can be used.
  const usable = [];
  for (const { source, slice } of slices) {
    const problem = sliceProblem(slice, shards);
    if (problem) {
      warnings.push(`Ignoring mutation slice ${source}: ${problem}.`);
    } else {
      usable.push({ source, slice });
    }
  }
  usable.sort((a, b) => a.slice.shard - b.slice.shard || compareText(a.source, b.source));

  // 2. Late re-run guard, per slice.
  const fresh = [];
  const staleShards = [];
  for (const entry of usable) {
    const { slice } = entry;
    if (sliceIsStale({ baseRunId: slice.baseRunId, progressRunId, currentRunId })) {
      staleShards.push(slice.shard);
      warnings.push(
        `Ignoring stale mutation slice of shard ${slice.shard}: it was computed from progress ` +
          `run "${norm(slice.baseRunId)}" but the restored progress is run "${norm(progressRunId)}" ` +
          '(late re-run guard).',
      );
    } else {
      fresh.push(entry);
    }
  }
  const staleOnly = usable.length > 0 && fresh.length === 0;

  // 3. Apply the fresh slices in shard order; the lowest shard wins a double claim.
  const claimedBy = new Map();
  const filesPerShard = new Map();
  let filesTaken = 0;
  for (const { slice } of fresh) {
    let taken = 0;
    for (const path of Object.keys(slice.files).sort(compareText)) {
      const entry = slice.files[path];
      if (
        !isPlainObject(entry) ||
        typeof entry.fingerprint !== 'string' ||
        entry.fingerprint === '' ||
        !(entry.results === null || isPlainObject(entry.results))
      ) {
        warnings.push(`Ignoring ${path} in the slice of shard ${slice.shard}: malformed entry.`);
        continue;
      }
      if (claimedBy.has(path) && claimedBy.get(path) !== slice.shard) {
        warnings.push(
          `${path} was tested by shards ${claimedBy.get(path)} and ${slice.shard}; ` +
            `keeping shard ${claimedBy.get(path)}.`,
        );
        continue;
      }
      claimedBy.set(path, slice.shard);

      if (entry.results === null) delete merged.files[path];
      else merged.files[path] = entry.results;

      const line = `${path} ${entry.fingerprint}`;
      const at = progressLines.findIndex((existing) => existing.trim().split(/\s+/)[0] === path);
      if (at >= 0) progressLines[at] = line;
      else progressLines.push(line);
      prints[path] = entry.fingerprint;
      taken++;
    }
    filesPerShard.set(slice.shard, (filesPerShard.get(slice.shard) ?? 0) + taken);
    filesTaken += taken;
  }

  // 4. Which shards of 1..M gave nothing usable.
  const seenShards = new Set(usable.map(({ slice }) => slice.shard));
  const missing = [];
  for (let shard = 1; shard <= shards; shard++) if (!seenShards.has(shard)) missing.push(shard);
  if (missing.length > 0) {
    warnings.push(`No mutation slice from shard(s): ${missing.join(', ')}.`);
  }

  const perShard = [...filesPerShard.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([shard, count]) => `shard ${shard}: ${count}`)
    .join(', ');
  let summary =
    `Mutation merge: ${fresh.length} of ${shards} slice(s) applied, ${filesTaken} file(s) taken` +
    (perShard ? ` (${perShard})` : '') +
    '.';
  if (staleShards.length > 0) summary += ` Stale: ${staleShards.join(', ')}.`;
  if (missing.length > 0) summary += ` Missing: ${missing.join(', ')}.`;

  const changed = filesTaken > 0;
  const sortedPrints = Object.fromEntries(
    Object.keys(prints)
      .sort(compareText)
      .map((path) => [path, prints[path]]),
  );
  return {
    changed,
    staleOnly,
    filesTaken,
    warnings,
    summary,
    reportText: JSON.stringify(merged, null, 2),
    progressText: progressLines.map((line) => `${line}\n`).join(''),
    fingerprintsText: JSON.stringify(sortedPrints, null, 2) + '\n',
  };
}

// ---------------------------------------------------------------------------
// File handling and CLI
// ---------------------------------------------------------------------------

/** Finds every mutation-shard.json below `dir`; a missing directory has none. */
function findSliceFiles(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...findSliceFiles(full));
    else if (entry.name === SLICE_FILE_NAME) found.push(full);
  }
  return found;
}

/**
 * @param {string} path
 * @param {string} what
 * @returns {unknown}
 */
function readJsonOrThrow(path, what) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read the ${what} ${path}: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`The ${what} ${path} is not valid JSON: ${error.message}`);
  }
}

/**
 * @param {string[]} argv options after the command, `--name value` pairs
 * @param {string[]} known
 * @param {string[]} repeatable
 * @returns {Record<string, string | string[]>}
 */
export function parseOptions(argv, known, repeatable = []) {
  const values = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    if (!name.startsWith('--') || !known.includes(name.slice(2))) {
      throw new Error(`Unknown argument: ${name}`);
    }
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${name}`);
    const key = name.slice(2);
    if (repeatable.includes(key)) (values[key] ??= []).push(argv[i + 1]);
    else values[key] = argv[i + 1];
  }
  return values;
}

function requireOption(values, name) {
  if (values[name] === undefined) throw new Error(`Missing --${name}`);
  return values[name];
}

function positiveInteger(text, name) {
  const value = Number(text);
  if (text === '' || !Number.isInteger(value) || value < 1) {
    throw new Error(`--${name} must be a positive integer`);
  }
  return value;
}

/** `export`: writes the slice of this job. Never fails because of missing inputs. */
export function runExport(argv) {
  const values = parseOptions(argv, ['tested', 'report', 'shard', 'shards', 'base-run-id', 'out']);
  const shards = positiveInteger(requireOption(values, 'shards'), 'shards');
  const shard = positiveInteger(requireOption(values, 'shard'), 'shard');
  if (shard > shards) throw new Error(`--shard must be from 1 to ${shards}`);
  const out = requireOption(values, 'out');
  const testedPath = requireOption(values, 'tested');
  const reportPath = requireOption(values, 'report');

  const tested = existsSync(testedPath) ? parseTested(readFileSync(testedPath, 'utf8')) : new Map();
  let report = null;
  if (tested.size > 0 && existsSync(reportPath)) {
    try {
      report = JSON.parse(readFileSync(reportPath, 'utf8'));
    } catch (error) {
      console.log(
        `::warning::Cannot read ${reportPath}, exporting an empty slice: ${error.message}`,
      );
      tested.clear();
    }
  } else if (tested.size > 0) {
    console.log(`::warning::${reportPath} is missing, exporting an empty slice.`);
    tested.clear();
  }

  const slice = buildSlice({
    tested,
    report,
    shard,
    shards,
    baseRunId: values['base-run-id'],
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(slice, null, 2) + '\n');
  console.log(`Exported ${tested.size} tested file(s) of shard ${shard}/${shards} to ${out}.`);
}

/** `merge`: applies the slices and writes the three files when anything was taken. */
export function runMerge(argv, env = process.env) {
  const values = parseOptions(
    argv,
    ['report', 'progress', 'fingerprints', 'shards', 'progress-run-id', 'current-run-id', 'slices'],
    ['slices'],
  );
  const reportPath = requireOption(values, 'report');
  const progressPath = requireOption(values, 'progress');
  const fingerprintsPath = requireOption(values, 'fingerprints');
  const shards = positiveInteger(requireOption(values, 'shards'), 'shards');

  // Everything that can fail on the base files happens before anything is written.
  const report = readJsonOrThrow(reportPath, 'base report');
  if (!isPlainObject(report) || !isPlainObject(report.files)) {
    throw new Error(`The base report ${reportPath} has no "files" object`);
  }
  let progressText;
  try {
    progressText = readFileSync(progressPath, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read the progress file ${progressPath}: ${error.message}`);
  }
  let fingerprints = {};
  if (existsSync(fingerprintsPath) && readFileSync(fingerprintsPath, 'utf8').trim() !== '') {
    fingerprints = readJsonOrThrow(fingerprintsPath, 'fingerprints file');
    if (!isPlainObject(fingerprints)) {
      throw new Error(`The fingerprints file ${fingerprintsPath} is not a JSON object`);
    }
  }

  const slices = [];
  const readWarnings = [];
  for (const dir of values.slices ?? []) {
    for (const source of findSliceFiles(dir)) {
      try {
        slices.push({ source, slice: JSON.parse(readFileSync(source, 'utf8')) });
      } catch (error) {
        readWarnings.push(`Ignoring mutation slice ${source}: unreadable (${error.message}).`);
      }
    }
  }

  const result = mergeSlices({
    report,
    progressText,
    fingerprints,
    slices,
    shards,
    progressRunId: values['progress-run-id'],
    currentRunId: values['current-run-id'],
  });

  for (const warning of [...readWarnings, ...result.warnings]) console.log(`::warning::${warning}`);
  console.log(result.summary);

  if (result.changed) {
    writeFileSync(reportPath, result.reportText);
    writeFileSync(progressPath, result.progressText);
    writeFileSync(fingerprintsPath, result.fingerprintsText);
  }

  if (env.GITHUB_OUTPUT) {
    appendFileSync(env.GITHUB_OUTPUT, `stale_only=${result.staleOnly}\n`);
  }
  if (result.staleOnly && env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, `${ALL_STALE_SUMMARY}\n`);
  }
  return result;
}

function main() {
  try {
    const [command, ...rest] = process.argv.slice(2);
    if (command === 'export') runExport(rest);
    else if (command === 'merge') runMerge(rest);
    else throw new Error('Usage: mutation-merge.mjs export|merge [options]');
  } catch (error) {
    console.error(`mutation-merge: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
