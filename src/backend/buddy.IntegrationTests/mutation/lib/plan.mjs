// Turns the mutable files into batches and shards, and the batches' test filters.
import { compare, featureOf, groupBy, listMutableFiles, unitOf } from './files.mjs';
import { createFingerprinter, readStrykerVersion } from './fingerprint.mjs';
import { buildFilter, recheckSelection, scanTests, selectTests } from './tests.mjs';

export const DEFAULT_MAX_FILES = 100;
/** Batch sizes are rounded up to a multiple of this when shards are balanced. */
export const WEIGHT_STEP = 25;

/**
 * Batches: the units of one feature joined in sorted order up to `maxFiles`. A unit larger than the
 * cap is a batch alone, and a file whose tests fall back to the whole suite is a batch alone.
 * `entries` is [{ path, selection }]; returns [{ key, feature, units, files }] sorted by key.
 */
export function planBatches(entries, { maxFiles = DEFAULT_MAX_FILES } = {}) {
  const selectionOf = new Map(entries.map((e) => [e.path, e.selection]));
  const batches = [];
  for (const [feature, featureFiles] of groupBy(entries.map((e) => e.path), featureOf)) {
    let current = null;
    const flush = () => {
      if (current) batches.push(current);
      current = null;
    };
    for (const [unit, unitFiles] of groupBy(featureFiles, unitOf)) {
      const alone = unitFiles.filter((f) => selectionOf.get(f)?.kind === 'suite');
      const grouped = unitFiles.filter((f) => !alone.includes(f));
      for (const file of alone) batches.push({ key: file, feature, units: [unit], files: [file] });
      if (!grouped.length) continue;
      if (grouped.length > maxFiles) {
        flush();
        batches.push({ key: unit, feature, units: [unit], files: grouped });
        continue;
      }
      if (current && current.files.length + grouped.length > maxFiles) flush();
      if (!current) current = { key: unit, feature, units: [], files: [] };
      current.units.push(unit);
      current.files.push(...grouped);
    }
    flush();
  }
  return batches.toSorted((a, b) => compare(a.key, b.key));
}

const weightOf = (batch) => Math.ceil(batch.files.length / WEIGHT_STEP) * WEIGHT_STEP;

/**
 * Longest-processing-time-first over rounded sizes; ties by batch key, then lowest shard.
 * Returns shards: [{ index (1-based), weight, batches }]; every batch is in exactly one shard.
 */
export function assignShards(batches, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) throw new Error(`shards must be a positive integer, got ${shardCount}`);
  const shards = Array.from({ length: shardCount }, (_, i) => ({ index: i + 1, weight: 0, batches: [] }));
  const ordered = batches.toSorted((a, b) => weightOf(b) - weightOf(a) || compare(a.key, b.key));
  for (const batch of ordered) {
    const target = shards.reduce((best, s) => (s.weight < best.weight ? s : best));
    target.batches.push(batch);
    target.weight += weightOf(batch);
  }
  for (const s of shards) s.batches.sort((a, b) => compare(a.key, b.key));
  return shards;
}

/**
 * Filters and log lines of a batch. `selections` maps path -> first-pass selection and `rechecks`
 * path -> re-check selection. `recheckFilter` equal to `filter` means no second check is needed.
 */
export function describeBatch(batch, selections, rechecks) {
  const first = batch.files.map((f) => selections.get(f));
  const wide = batch.files.map((f) => rechecks.get(f));
  const filter = buildFilter(first);
  const recheckFilter = buildFilter(wide);
  const fallbacks = first.filter((s) => s.kind === 'suite').length;
  const kinds = [...new Set(first.map((s) => s.kind))].toSorted(compare).join(', ');
  const added = [...new Set(wide.flatMap((s) => s.added ?? []))].toSorted(compare);
  const lines = [
    `batch ${batch.key}: ${batch.files.length} file(s), first-pass tests: ${kinds}; filter: ${filter || '(whole suite)'}`,
    ...(fallbacks ? [`batch ${batch.key}: ${fallbacks} file(s) fell back to the whole suite`] : []),
    ...first.filter((s) => s.kind === 'suite').map((s) => `  reason: ${s.reason}`),
    `batch ${batch.key}: re-check filter: ${recheckFilter || '(whole suite)'}${added.length ? `; added: ${added.join(', ')}` : ''}`,
  ];
  return { filter, recheckFilter, needsRecheck: filter !== recheckFilter, suiteFallbacks: fallbacks, lines };
}

/**
 * Everything the batch CLI needs from the working tree: files with selection, re-check selection
 * and fingerprint, plus the batches and their descriptions.
 */
export function planAll({ sourceRoot, testRoot, toolsJson, maxFiles = DEFAULT_MAX_FILES }) {
  const index = scanTests(testRoot);
  const fingerprint = createFingerprinter({ sourceRoot, testRoot, strykerVersion: readStrykerVersion(toolsJson) });
  const paths = listMutableFiles(sourceRoot);
  const selections = new Map(paths.map((p) => [p, selectTests(p, index)]));
  const rechecks = new Map(paths.map((p) => [p, recheckSelection(p, index)]));
  const files = paths.map((path) => ({ path, fingerprint: fingerprint(path, selections.get(path)) }));
  const batches = planBatches(paths.map((path) => ({ path, selection: selections.get(path) })), { maxFiles });
  const described = new Map(batches.map((b) => [b.key, describeBatch(b, selections, rechecks)]));
  return { files, batches, selections, rechecks, described };
}
