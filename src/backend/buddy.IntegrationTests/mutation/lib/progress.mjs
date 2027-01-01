// Progress of the nightly backend mutation run: which source files have been tested, at which
// fingerprint. The file is `.backend-mutation-progress`, one `<path> <fingerprint>` line per file
// (the same shape as the frontend's `.mutation-batch-progress`).
//
// Everything here is pure or touches only the files it is given. The planning library supplies the
// file list and the fingerprints; this module takes them as parameters:
//   files: [{ path, fingerprint }]   the mutable files now present, with their current fingerprint
//   progress: Map<path, fingerprint> what was last recorded
//   results: { [path]: { fingerprint, ... } }  the results store (see results.mjs), optional
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Parses the progress file text. Blank and malformed lines are ignored; a later line wins. */
export function parseProgress(text) {
  const progress = new Map();
  for (const line of String(text ?? '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const split = trimmed.lastIndexOf(' ');
    if (split <= 0) continue;
    const path = trimmed.slice(0, split).trim();
    const fingerprint = trimmed.slice(split + 1).trim();
    if (path && fingerprint) progress.set(path, fingerprint);
  }
  return progress;
}

/** Serialises to the file format, sorted by path so the file is stable and diffable. */
export function serializeProgress(progress) {
  const lines = [...progress.entries()]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, fingerprint]) => `${path} ${fingerprint}`);
  return lines.length ? `${lines.join('\n')}\n` : '';
}

/** Reads the progress file; a missing file is empty progress. */
export function readProgress(file) {
  try {
    return parseProgress(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return new Map();
    throw err;
  }
}

/**
 * Writes a file so a reader (or a kill) never sees half of it: the content goes to a temp file in
 * the same directory, which is then renamed over the target. A leftover temp file is harmless.
 */
export function writeFileAtomic(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, content);
    renameSync(tmp, file);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

export function writeProgress(file, progress) {
  writeFileAtomic(file, serializeProgress(progress));
}

/**
 * Reads the keys of the batches that were cut off and have not finished since, the latest last. A
 * missing file is an empty list. So is a damaged one: it only decides the order of the batches.
 */
export function readCutOff(file) {
  try {
    const keys = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(keys) ? [...new Set(keys.filter((key) => typeof key === 'string'))] : [];
  } catch (err) {
    if (err.code === 'ENOENT' || err instanceof SyntaxError) return [];
    throw err;
  }
}

export function writeCutOff(file, keys) {
  writeFileAtomic(file, `${JSON.stringify(keys, null, 2)}\n`);
}

/** Returns progress without the entries whose path is no longer a mutable file (renamed, deleted). */
export function pruneProgress(progress, existingPaths) {
  const keep = new Set(existingPaths);
  return new Map([...progress].filter(([path]) => keep.has(path)));
}

/**
 * Records a finished batch: every file of the batch gets its fingerprint, whatever the report said
 * about it (zero mutants, all Ignored, all CompileError, absent from the report). Otherwise such a
 * file would be queued again every night. Returns a new Map.
 */
export function recordBatch(progress, batchFiles) {
  const next = new Map(progress);
  for (const { path, fingerprint } of batchFiles) next.set(path, fingerprint);
  return next;
}

/**
 * Sorts the current files into:
 *  - untested: nothing recorded for the path
 *  - stale:    recorded, but at an older fingerprint (the progress file, or the results store, says so)
 *  - covered:  recorded at the current fingerprint
 * `due` is what a run should queue: the untested files, plus the stale ones with `rerunChanged`
 * (the CI mode). Without it a stale file stays covered until the progress is reset.
 * Lists keep the order of `files`.
 */
export function classifyFiles(files, progress, { results = {}, rerunChanged = false } = {}) {
  const untested = [];
  const stale = [];
  const covered = [];
  for (const file of files) {
    const recorded = progress.get(file.path);
    if (recorded === undefined) {
      untested.push(file);
      continue;
    }
    const stored = results[file.path]?.fingerprint;
    const isStale = recorded !== file.fingerprint || (stored !== undefined && stored !== file.fingerprint);
    (isStale ? stale : covered).push(file);
  }
  const due = rerunChanged ? files.filter((f) => !covered.includes(f)) : untested;
  return { untested, stale, covered, due };
}
