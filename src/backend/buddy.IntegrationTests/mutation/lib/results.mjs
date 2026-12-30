// The slim results store of the nightly backend mutation run, `backend-mutation-results.json`:
//   { "<path>": { fingerprint, testedAt, counts, survivors: [...] } }
// keyed by the path relative to src/backend/buddy. `counts` has killed, timeout, survived,
// noCoverage, notVerified, compileError, ignored. `survivors[]` holds line, mutator, original,
// replacement, status and `by`; no file source, so the artifact stays small.
//
// Coverage mode: a run with `coverage-analysis: off` tests every mutant, so its NoCoverage mutants
// are real: no test reaches them. A run with `perTest` (the whole suite) can report NoCoverage for
// code the tests do run (#361), so there those mutants are not verified: they count under
// `notVerified` and are listed in `unverified[]` (same shape as a survivor), outside `survived`,
// `noCoverage` and the open survivors. `unverified` is only written for perTest entries; an entry
// without it (an old entry, or an `off` run) has none (see notVerifiedMutants).
//
// Input is a Stryker.NET JSON report (reporter `Json`). Stryker lists every source file of the
// project, also those outside the run's `mutate` scope: those have no mutants, or only mutants with
// statusReason "Removed by mutate filter". They are dropped, as survivors.mjs does.
import { readFileSync } from 'node:fs';
import { writeFileAtomic } from './progress.mjs';

export const COUNT_KEYS = ['killed', 'timeout', 'survived', 'noCoverage', 'notVerified', 'compileError', 'ignored'];

const STATUS_TO_COUNT = {
  Killed: 'killed',
  Timeout: 'timeout',
  Survived: 'survived',
  NoCoverage: 'noCoverage',
  CompileError: 'compileError',
  Ignored: 'ignored',
};
const SURVIVOR_STATUSES = new Set(['Survived', 'NoCoverage']);
const REMOVED_BY_FILTER = 'Removed by mutate filter';

/** The coverage mode a run used: `perTest` leaves NoCoverage unverified, anything else (`off`) is exact. */
const PER_TEST = 'perTest';
const DEFAULT_MODE = 'off';

export const emptyCounts = () => Object.fromEntries(COUNT_KEYS.map((k) => [k, 0]));

const norm = (p) => String(p).replaceAll('\\', '/').replace(/^\.\//, '');

/** Report keys are absolute paths; show them relative to the report's projectRoot. */
function relativeTo(report) {
  const root = report.projectRoot ? norm(report.projectRoot).replace(/\/?$/, '/') : '';
  return (key) => (root && norm(key).startsWith(root) ? norm(key).slice(root.length) : norm(key));
}

/** The text a mutant replaced, cut from the file source by its location (1-based line and column). */
export function originalSnippet(source, location) {
  const lines = String(source ?? '').split('\n');
  const { start, end } = location;
  if (!start || !end) return '';
  if (start.line === end.line) return (lines[start.line - 1] ?? '').slice(start.column - 1, end.column - 1);
  const parts = [(lines[start.line - 1] ?? '').slice(start.column - 1)];
  for (let l = start.line + 1; l < end.line; l++) parts.push(lines[l - 1] ?? '');
  parts.push((lines[end.line - 1] ?? '').slice(0, end.column - 1));
  return parts.join('\n');
}

/** One mutant of a report file, in the shape of the store. */
const storedMutant = (file, m) => ({
  line: m.location?.start?.line ?? 0,
  mutator: m.mutatorName ?? '',
  original: originalSnippet(file.source, m.location ?? {}),
  replacement: m.replacement ?? '',
  status: m.status,
  by: null,
});

const byLine = (a, b) => a.line - b.line || a.mutator.localeCompare(b.mutator);

/** Counts, survivors and (perTest only) unverified mutants of one report file entry. */
function reduceFile(file, mode) {
  const perTest = mode === PER_TEST;
  const counts = emptyCounts();
  const survivors = [];
  const unverified = [];
  for (const m of file.mutants ?? []) {
    if (m.statusReason === REMOVED_BY_FILTER) continue;
    const key = STATUS_TO_COUNT[m.status];
    if (!key) continue; // Pending and unknown statuses prove nothing
    if (perTest && m.status === 'NoCoverage') {
      counts.notVerified++;
      unverified.push(storedMutant(file, m));
      continue;
    }
    counts[key]++;
    if (SURVIVOR_STATUSES.has(m.status)) survivors.push(storedMutant(file, m));
  }
  survivors.sort(byLine);
  unverified.sort(byLine);
  return { counts, survivors, unverified };
}

const inScope = (file) => (file.mutants ?? []).some((m) => m.statusReason !== REMOVED_BY_FILTER);

/**
 * Reduces a report to one entry per file of the batch.
 *  report:   parsed Stryker JSON
 *  batch:    [{ path, fingerprint }]  every file the batch was meant to test
 *  testedAt: ISO timestamp to store
 *  mode:     the run's coverage-analysis, `off` (default) or `perTest`. With `perTest` the NoCoverage
 *            mutants are not verified: they go to `counts.notVerified` and `unverified[]`.
 * Every batch file gets an entry, with zero counts when the report has no mutants for it (zero
 * mutants, absent from the report, outside the scope), so it can be recorded as covered. Report
 * files that are not in the batch are dropped.
 */
export function reduceReport(report, batch, testedAt, mode = DEFAULT_MODE) {
  const find = fileFinder(report);
  const entries = {};
  for (const { path, fingerprint } of batch) {
    const file = find(path);
    const { counts, survivors, unverified } = file ? reduceFile(file, mode) : { counts: emptyCounts(), survivors: [], unverified: [] };
    entries[path] = { fingerprint, testedAt, counts, survivors, ...(mode === PER_TEST && { unverified }) };
  }
  return entries;
}

/**
 * Reduces the report of a survivor re-check: as reduceReport, plus `killed`, the mutants the run
 * killed or timed out on, which mergeRecheck needs to credit a kill to the right survivor.
 */
export function reduceRecheck(report, batch, testedAt, mode = DEFAULT_MODE) {
  const find = fileFinder(report);
  const entries = reduceReport(report, batch, testedAt, mode);
  for (const [path, entry] of Object.entries(entries)) {
    const file = find(path);
    entry.killed = (file?.mutants ?? []).filter((m) => m.status === 'Killed' || m.status === 'Timeout').map((m) => storedMutant(file, m));
  }
  return entries;
}

/** Returns `find(path)`: the report's entry of a source file that was in the run's scope. */
function fileFinder(report) {
  report ??= {};
  const rel = relativeTo(report);
  const byPath = new Map();
  for (const [key, file] of Object.entries(report.files ?? {})) {
    if (inScope(file)) byPath.set(rel(key), file);
  }
  return (path) => byPath.get(norm(path)) ?? findBySuffix(byPath, norm(path));
}

function findBySuffix(byPath, path) {
  for (const [key, file] of byPath) if (key.endsWith(`/${path}`) || path.endsWith(`/${key}`)) return file;
  return undefined;
}

const sameMutant = (a, b) =>
  a.line === b.line && a.mutator === b.mutator && a.original === b.original && a.replacement === b.replacement;

/**
 * The survivors a re-check entry says nothing about, so a whole-file run may still find them. A
 * mutant the re-check lists as unverified (perTest NoCoverage) was found: another perTest run would
 * say the same, so it is not returned here, and mergeRecheck keeps it as a survivor.
 */
export function unsettledSurvivors(entry, again) {
  const reported = [...again.survivors, ...again.killed, ...(again.unverified ?? [])];
  return openSurvivors(entry).filter((s) => {
    const at = reported.findIndex((r) => sameMutant(r, s));
    if (at !== -1) reported.splice(at, 1);
    return at === -1;
  });
}

/**
 * The re-check entry of a file that was run by spans and then whole: the whole-file view, except that
 * a mutant the span run killed stays killed (a perTest run can report it as NoCoverage afterwards).
 */
export function keepSpanKills(span, whole) {
  const next = { ...whole, survivors: [...whole.survivors], killed: [...whole.killed], unverified: [...(whole.unverified ?? [])] };
  const seen = [...whole.killed];
  for (const k of span.killed) {
    const at = seen.findIndex((r) => sameMutant(r, k));
    if (at !== -1) {
      seen.splice(at, 1);
      continue;
    }
    for (const list of [next.survivors, next.unverified]) {
      const i = list.findIndex((r) => sameMutant(r, k));
      if (i === -1) continue;
      list.splice(i, 1);
      break;
    }
    next.killed.push(k);
  }
  return next;
}

/**
 * Merges the survivor re-check into a batch's entries. `recheck` is the reduced result of the
 * second run (reduceRecheck's output) and `by` says what it ran against ("feature" or
 * "suite"). A survivor the re-check killed (or timed out) is recorded as Killed with `by`; the
 * counts move with it. One re-check mutant settles at most one survivor. Returns new entries.
 */
export function mergeRecheck(entries, recheck, by) {
  const merged = {};
  for (const [path, entry] of Object.entries(entries)) {
    const again = recheck[path];
    if (!again) {
      merged[path] = entry;
      continue;
    }
    // A survivor the re-check lists as unverified (perTest NoCoverage) stays what it was: Survived
    // stays Survived, no status or count change. It is not credited as killed either.
    const unverified = [...(again.unverified ?? [])];
    // A survivor is only credited as killed when the re-check lists that same mutant as killed. One
    // it doesn't report at all (a span can cover other mutants) stays a survivor.
    const remaining = [...again.survivors];
    const killed = [...again.killed];
    const counts = { ...entry.counts };
    const survivors = [];
    for (const s of entry.survivors) {
      const unseen = unverified.findIndex((r) => sameMutant(r, s));
      if (unseen !== -1) {
        unverified.splice(unseen, 1);
        survivors.push(s);
        continue;
      }
      const at = remaining.findIndex((r) => sameMutant(r, s));
      if (at !== -1) {
        // still surviving; the re-check may have changed Survived <-> NoCoverage
        const [still] = remaining.splice(at, 1);
        if (still.status !== s.status) {
          counts[STATUS_TO_COUNT[s.status]]--;
          counts[STATUS_TO_COUNT[still.status]]++;
        }
        survivors.push({ ...s, status: still.status });
        continue;
      }
      const dead = killed.findIndex((r) => sameMutant(r, s));
      if (dead === -1) {
        survivors.push(s);
      } else {
        killed.splice(dead, 1);
        counts[STATUS_TO_COUNT[s.status]]--;
        counts.killed++;
        survivors.push({ ...s, status: 'Killed', by });
      }
    }
    // Killed-by-recheck entries are kept in the list (status Killed, `by` set) so the store shows
    // what the wider filter caught; they no longer count as survivors.
    merged[path] = { ...entry, counts, survivors };
  }
  return merged;
}

/** Survivors that are still open (Survived or NoCoverage). */
export const openSurvivors = (entry) => (entry.survivors ?? []).filter((s) => SURVIVOR_STATUSES.has(s.status));

/** The mutants a whole-suite (perTest) run left unverified; none for an old entry or an `off` run. */
export const notVerifiedMutants = (entry) => entry.unverified ?? [];

/** Merges new entries into the store (the newest `testedAt` wins per file). Returns a new store. */
export function mergeResults(store, entries) {
  const next = { ...store };
  for (const [path, entry] of Object.entries(entries)) {
    const old = next[path];
    if (!old || String(entry.testedAt) >= String(old.testedAt)) next[path] = entry;
  }
  return next;
}

/** Drops the files that are no longer mutable (renamed, deleted). */
export function dropMissing(store, existingPaths) {
  const keep = new Set(existingPaths);
  return Object.fromEntries(Object.entries(store).filter(([path]) => keep.has(path)));
}

export function readResults(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
}

export function writeResults(file, store) {
  const sorted = Object.fromEntries(Object.entries(store).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  writeFileAtomic(file, `${JSON.stringify(sorted, null, 2)}\n`);
}
