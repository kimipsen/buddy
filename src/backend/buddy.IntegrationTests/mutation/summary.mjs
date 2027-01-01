#!/usr/bin/env node
// Markdown summary of the nightly backend mutation run (job summary of a shard, and the total of
// `backend-summary`).
//
//   node summary.mjs [--results FILE]... [--batch-run FILE]... [--files-total N] [--stale N]
//                    [--untested N] [--title TEXT] [--out FILE] [--aggregate FILE]
//
//   --results FILE     a `backend-mutation-results.json` (repeatable; shards of one run are merged and,
//                      per file, the entry with the newest `testedAt` wins)
//   --batch-run FILE   a `reports/batch-run.json` written by batch.mjs (repeatable): one row per batch
//                      with minutes, and the failed and discarded batches with reason and log tail
//   --files-total N    mutable files in the backend, for "files covered of total"
//   --stale N, --untested N   counts from `batch.mjs --status`
//   --out FILE         write the markdown there instead of stdout
//   --aggregate FILE   write the aggregate (totals, score, files, open survivors) as JSON
//
// Score (decision 12 of the plan, the one definition; the docs repeat it):
//   (killed + timeout) / (killed + timeout + survived + noCoverage)
// `compileError`, `ignored` and `notVerified` (NoCoverage of whole-suite perTest runs, which the
// coverage analysis cannot vouch for) are outside the denominator. With nothing in the denominator
// the score is null and shown as "n/a".
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COUNT_KEYS, emptyCounts, mergeResults, openSurvivors, readResults } from './lib/results.mjs';

/** Score in percent, or null when no mutant counts. */
export function score(counts) {
  const detected = (counts.killed ?? 0) + (counts.timeout ?? 0);
  const denominator = detected + (counts.survived ?? 0) + (counts.noCoverage ?? 0);
  return denominator === 0 ? null : (detected / denominator) * 100;
}

export const formatScore = (counts) => {
  const s = score(counts);
  return s === null ? 'n/a' : `${s.toFixed(2)} %`;
};

export function sumCounts(counts) {
  const total = emptyCounts();
  for (const c of counts) for (const k of COUNT_KEYS) total[k] += c?.[k] ?? 0;
  return total;
}

/** Merges the stores of several shards: per file the newest `testedAt` wins (ties: the later store). */
export function mergeStores(stores) {
  return stores.reduce((merged, store) => mergeResults(merged, store), {});
}

/**
 * The aggregate `backend-summary` needs: totals, score, files and the open survivors per file.
 *  store: merged results ({ path: { counts, survivors, ... } })
 *  opts:  { filesTotal, stale, untested }   all optional
 */
export function aggregate(store, { filesTotal = null, stale = null, untested = null } = {}) {
  const entries = Object.entries(store).toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const totals = sumCounts(entries.map(([, e]) => e.counts));
  const survivors = {};
  const notVerifiedFiles = {};
  for (const [path, entry] of entries) {
    const open = openSurvivors(entry);
    if (open.length) survivors[path] = open;
    const unverified = entry.counts?.notVerified ?? 0;
    if (unverified > 0) notVerifiedFiles[path] = unverified;
  }
  return {
    totals,
    score: score(totals),
    notVerified: totals.notVerified,
    notVerifiedFiles,
    filesCovered: entries.length,
    filesTotal,
    stale,
    untested,
    openSurvivors: Object.values(survivors).reduce((n, list) => n + list.length, 0),
    survivors,
  };
}

const num = (n) => Number(n).toLocaleString('en-US');
const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');

function table(header, rows) {
  const lines = [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`];
  for (const row of rows) lines.push(`| ${row.map(cell).join(' | ')} |`);
  return lines.join('\n');
}

/** Batch rows of several `batch-run.json` files, in the order given. */
export function collectBatches(runs) {
  return runs.flatMap((run, i) =>
    (run.batches ?? []).map((b) => ({ ...b, shard: run.shard ?? i + 1 })),
  );
}

/** A batch that the cap or the budget cut off is not broken: the next night tries it again. */
const CUT_OFF = 'was cut off by the batch cap (or the shard budget); it will be tried again tomorrow';
function reasonText(b) {
  return b.reason === 'batch-budget' || b.reason === 'deadline' ? `${b.reason}: ${CUT_OFF}` : b.reason;
}

function coveredLine(agg) {
  const of = agg.filesTotal === null ? '' : ` of ${num(agg.filesTotal)}`;
  const parts = [`**Files covered:** ${num(agg.filesCovered)}${of}`];
  if (agg.stale !== null) parts.push(`stale: ${num(agg.stale)}`);
  if (agg.untested !== null) parts.push(`untested: ${num(agg.untested)}`);
  return parts.join(', ');
}

/**
 * The markdown. `runs` are parsed `batch-run.json` files. A run without a finished batch and with
 * failed or discarded ones is shown as such, so a night without progress does not look green.
 */
export function renderSummary(agg, runs = [], { title = 'Backend mutation testing' } = {}) {
  const t = agg.totals;
  const out = [`## ${title}`, ''];
  out.push(`**Score:** ${formatScore(t)} (killed + timed out of killed + timed out + survived + no coverage; not verified, compile errors and ignored mutants are not counted)`, '');
  out.push(table(
    ['Killed', 'Timed out', 'Survived', 'No coverage', 'Not verified', 'Compile error', 'Ignored'],
    [[t.killed, t.timeout, t.survived, t.noCoverage, t.notVerified, t.compileError, t.ignored].map(num)],
  ), '');
  if (t.notVerified > 0) {
    out.push(`**Not verified:** ${num(t.notVerified)} mutant(s) with no covering test in a whole-suite run; they are not in the score.`, '');
  }
  out.push(coveredLine(agg), '');

  const batches = collectBatches(runs);
  const finished = batches.filter((b) => b.status === 'finished');
  const notFinished = batches.filter((b) => b.status !== 'finished');

  if (finished.length) {
    out.push('### Batches', '');
    out.push(table(
      ['Shard', 'Batch', 'Files', 'Minutes', 'Killed', 'Timed out', 'Survived', 'No coverage', 'Not verified', 'Score'],
      finished.map((b) => {
        const c = b.counts ?? emptyCounts();
        return [b.shard, b.key, b.files, b.minutes, c.killed, c.timeout, c.survived, c.noCoverage, c.notVerified ?? 0, formatScore(c)];
      }),
    ), '');
    out.push(`Batch time: ${num(finished.reduce((n, b) => n + (b.minutes ?? 0), 0))} min in ${num(finished.length)} batch(es).`, '');
  }

  if (notFinished.length) {
    out.push('### Failed and discarded batches', '');
    out.push(table(
      ['Shard', 'Batch', 'Status', 'Reason', 'Minutes'],
      notFinished.map((b) => [b.shard, b.key, b.status, reasonText(b), b.minutes ?? 0]),
    ), '');
    for (const b of notFinished) {
      const tail = (b.tail ?? []).join('\n');
      if (!tail) continue;
      out.push(`<details><summary>${cell(b.key)}: last log lines</summary>`, '', '```', tail, '```', '', '</details>', '');
    }
  }

  const skipped = runs.reduce((n, r) => n + Math.max(r.skipped ?? 0, 0), 0);
  if (!finished.length && (notFinished.length || skipped)) {
    out.push(`> **No batch finished in this run** (${notFinished.length} failed or discarded, ${num(skipped)} not started). The numbers above are from earlier runs.`, '');
  } else if (skipped) {
    out.push(`${num(skipped)} batch(es) not started (budget reached); the next run continues with them.`, '');
  }

  out.push(`### Open survivors: ${num(agg.openSurvivors)}`, '');
  const rows = Object.entries(agg.survivors).map(([path, list]) => [path, list.length]);
  if (rows.length) out.push(table(['File', 'Survivors'], rows), '');

  if (t.notVerified > 0) {
    out.push(`### Not verified: ${num(t.notVerified)}`, '');
    out.push(table(['File', 'Not verified'], Object.entries(agg.notVerifiedFiles ?? {}).map(([path, n]) => [path, num(n)])), '');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function parseArgs(argv) {
  const opts = { results: [], batchRuns: [], filesTotal: null, stale: null, untested: null, title: undefined, out: null, aggregate: null };
  const int = (flag, v) => {
    if (!/^\d+$/.test(v ?? '')) throw new Error(`${flag} needs a non-negative integer`);
    return Number(v);
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[++i];
    if (value === undefined) throw new Error(`${flag} needs a value`);
    switch (flag) {
      case '--results': opts.results.push(value); break;
      case '--batch-run': opts.batchRuns.push(value); break;
      case '--files-total': opts.filesTotal = int(flag, value); break;
      case '--stale': opts.stale = int(flag, value); break;
      case '--untested': opts.untested = int(flag, value); break;
      case '--title': opts.title = value; break;
      case '--out': opts.out = value; break;
      case '--aggregate': opts.aggregate = value; break;
      default: throw new Error(`unknown option ${flag}`);
    }
  }
  return opts;
}

export function main(argv, stdout = process.stdout) {
  const opts = parseArgs(argv);
  const store = mergeStores(opts.results.map((f) => readResults(f)));
  const runs = opts.batchRuns.flatMap((f) => {
    try {
      return [readJson(f)];
    } catch (err) {
      if (err.code === 'ENOENT') return []; // a shard that died before writing its run file
      throw err;
    }
  });
  const agg = aggregate(store, opts);
  const markdown = renderSummary(agg, runs, opts.title ? { title: opts.title } : undefined);
  if (opts.out) writeFileSync(opts.out, markdown);
  else stdout.write(markdown);
  if (opts.aggregate) writeFileSync(opts.aggregate, `${JSON.stringify(agg, null, 2)}\n`);
  return agg;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`summary.mjs: ${err.message}`);
    process.exit(2);
  }
}
