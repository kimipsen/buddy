// Slice export and merge for the sharded nightly frontend mutation run.
//
// Every test job tests its own share of the files and uploads a small slice
// (reports/mutation-shard.json) with only the results of the files it tested.
// The merge job restores the shared progress and applies the slices to it.
//
// CLI:
//   node scripts/mutation-merge.mjs export --tested FILE --report FILE
//        --shard N --shards M [--base-progress-id ID] --out FILE
//   node scripts/mutation-merge.mjs merge --report FILE --progress FILE
//        --fingerprints FILE --shards M [--progress-id P] [--current-run-id C]
//        [--lineage FILE] --slices DIR [--slices DIR ...]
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
 * Saved progresses that the current run built on, without another run's save in
 * between: only when the restored progress was saved by this very run, else none.
 *
 * @param {{ runId?: unknown, bases?: unknown } | null | undefined} lineage
 * @param {unknown} currentRunId
 * @returns {string[]}
 */
function ownBases(lineage, currentRunId) {
  const current = norm(currentRunId);
  if (current === '' || norm(lineage?.runId) !== current || !Array.isArray(lineage?.bases)) {
    return [];
  }
  return lineage.bases.map(norm);
}

/**
 * Late re-run guard. A slice is fresh when the progress it was computed from
 * (`baseProgressId`) is the progress the merge now holds (`progressId`), or one
 * that this run already built that progress on (`lineage`: a re-run of the same
 * run). Anything else means that another run saved in between, so the slice may
 * be older than what is saved. Ids are artifact ids, unique per save: a run id
 * would be reused by a re-run. An empty id is "no saved progress" (first run ever).
 *
 * @param {{ baseProgressId?: unknown, progressId?: unknown, currentRunId?: unknown,
 *           lineage?: { runId?: unknown, bases?: unknown } | null }} ids
 * @returns {boolean}
 */
export function sliceIsStale({ baseProgressId, progressId, currentRunId, lineage }) {
  const base = norm(baseProgressId);
  return base !== norm(progressId) && !ownBases(lineage, currentRunId).includes(base);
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
 *           shard: number, shards: number, baseProgressId?: unknown }} input
 */
export function buildSlice({ tested, report, shard, shards, baseProgressId }) {
  const reportFiles = isPlainObject(report?.files) ? report.files : {};
  const files = {};
  for (const path of [...tested.keys()].sort(compareText)) {
    files[path] = {
      fingerprint: tested.get(path),
      results: Object.hasOwn(reportFiles, path) ? reportFiles[path] : null,
    };
  }
  return {
    version: SLICE_VERSION,
    shard,
    shards,
    baseProgressId: String(baseProgressId ?? ''),
    files,
  };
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

/** Keeps the slices that can be used, in shard order; the others are warned about. */
function selectUsableSlices(slices, shards, warnings) {
  const usable = [];
  for (const { source, slice } of slices) {
    const problem = sliceProblem(slice, shards);
    if (problem) {
      warnings.push(`Ignoring mutation slice ${source}: ${problem}.`);
    } else {
      usable.push({ source, slice });
    }
  }
  return usable.sort((a, b) => a.slice.shard - b.slice.shard || compareText(a.source, b.source));
}

/** Late re-run guard, per slice: splits the usable slices into fresh and stale ones. */
function dropStaleSlices(usable, { progressId, currentRunId, lineage }, warnings) {
  const fresh = [];
  const staleShards = [];
  for (const entry of usable) {
    const { slice } = entry;
    if (sliceIsStale({ baseProgressId: slice.baseProgressId, progressId, currentRunId, lineage })) {
      staleShards.push(slice.shard);
      warnings.push(
        `Ignoring stale mutation slice of shard ${slice.shard}: it was computed from progress ` +
          `"${norm(slice.baseProgressId)}" but the restored progress is "${norm(progressId)}" ` +
          '(late re-run guard).',
      );
    } else {
      fresh.push(entry);
    }
  }
  return { fresh, staleShards };
}

function isWellFormedEntry(entry) {
  return (
    isPlainObject(entry) &&
    typeof entry.fingerprint === 'string' &&
    entry.fingerprint !== '' &&
    (entry.results === null || isPlainObject(entry.results))
  );
}

/**
 * Applies one fresh slice to the merge state (report, fingerprints, progress lines, claims) and
 * returns how many files it took.
 */
function applySlice(slice, { merged, prints, progressLines, warnings, claimedBy }) {
  let taken = 0;
  for (const path of Object.keys(slice.files).sort(compareText)) {
    const entry = slice.files[path];
    if (!isWellFormedEntry(entry)) {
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
  return taken;
}

/** Which shards of 1..M gave nothing usable. */
function missingShards(usable, shards) {
  const seenShards = new Set(usable.map(({ slice }) => slice.shard));
  const missing = [];
  for (let shard = 1; shard <= shards; shard++) if (!seenShards.has(shard)) missing.push(shard);
  return missing;
}

function buildSummary({ applied, shards, filesTaken, filesPerShard, staleShards, missing }) {
  const perShard = [...filesPerShard.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([shard, count]) => `shard ${shard}: ${count}`)
    .join(', ');
  let summary =
    `Mutation merge: ${applied} of ${shards} slice(s) applied, ${filesTaken} file(s) taken` +
    (perShard ? ` (${perShard})` : '') +
    '.';
  if (staleShards.length > 0) summary += ` Stale: ${staleShards.join(', ')}.`;
  if (missing.length > 0) summary += ` Missing: ${missing.join(', ')}.`;
  return summary;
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
 *   progressId?: unknown,
 *   currentRunId?: unknown,
 *   lineage?: { runId?: unknown, bases?: unknown } | null,
 * }} input
 */
export function mergeSlices({
  report,
  progressText,
  fingerprints,
  slices,
  shards,
  progressId,
  currentRunId,
  lineage,
}) {
  const warnings = [];
  const merged = structuredClone(report);
  const prints = { ...fingerprints };
  const progressLines = progressText.split(/\r?\n/).filter((line) => line.trim() !== '');

  const usable = selectUsableSlices(slices, shards, warnings);
  const { fresh, staleShards } = dropStaleSlices(
    usable,
    { progressId, currentRunId, lineage },
    warnings,
  );
  const staleOnly = usable.length > 0 && fresh.length === 0;

  // Apply the fresh slices in shard order; the lowest shard wins a double claim.
  const state = { merged, prints, progressLines, warnings, claimedBy: new Map() };
  const filesPerShard = new Map();
  let filesTaken = 0;
  for (const { slice } of fresh) {
    const taken = applySlice(slice, state);
    filesPerShard.set(slice.shard, (filesPerShard.get(slice.shard) ?? 0) + taken);
    filesTaken += taken;
  }

  const missing = missingShards(usable, shards);
  if (missing.length > 0) {
    warnings.push(`No mutation slice from shard(s): ${missing.join(', ')}.`);
  }
  const summary = buildSummary({
    applied: fresh.length,
    shards,
    filesTaken,
    filesPerShard,
    staleShards,
    missing,
  });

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
    lineage: {
      runId: norm(currentRunId),
      bases: [...new Set([...ownBases(lineage, currentRunId), norm(progressId)])],
    },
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
 * Parsed JSON object, or `null` when the file is missing or empty.
 *
 * @param {string} path
 * @param {string} what
 * @returns {Record<string, unknown> | null}
 */
function readOptionalObject(path, what) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Cannot read the ${what} ${path}: ${error.message}`);
  }
  if (text.trim() === '') return null;
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`The ${what} ${path} is not valid JSON: ${error.message}`);
  }
  if (!isPlainObject(value)) throw new Error(`The ${what} ${path} is not a JSON object`);
  return value;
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
  const values = parseOptions(argv, [
    'tested',
    'report',
    'shard',
    'shards',
    'base-progress-id',
    'out',
  ]);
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
    baseProgressId: values['base-progress-id'],
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(slice, null, 2) + '\n');
  console.log(`Exported ${tested.size} tested file(s) of shard ${shard}/${shards} to ${out}.`);
}

/** `merge`: applies the slices and writes the three files when anything was taken. */
export function runMerge(argv, env = process.env) {
  const values = parseOptions(
    argv,
    [
      'report',
      'progress',
      'fingerprints',
      'shards',
      'progress-id',
      'current-run-id',
      'lineage',
      'slices',
    ],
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
  const fingerprints = readOptionalObject(fingerprintsPath, 'fingerprints file') ?? {};
  const lineagePath = values.lineage;
  const lineage = lineagePath ? readOptionalObject(lineagePath, 'lineage file') : null;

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
    progressId: values['progress-id'],
    currentRunId: values['current-run-id'],
    lineage,
  });

  for (const warning of [...readWarnings, ...result.warnings]) console.log(`::warning::${warning}`);
  console.log(result.summary);

  if (result.changed) {
    writeFileSync(reportPath, result.reportText);
    writeFileSync(progressPath, result.progressText);
    writeFileSync(fingerprintsPath, result.fingerprintsText);
  }

  // Saved with the progress, also when nothing changed: the save gets a new id.
  if (lineagePath) writeFileSync(lineagePath, JSON.stringify(result.lineage) + '\n');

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
