// Turns the mutable files into batches and shards, and the batches' test filters.
import { compare, featureOf, groupBy, listMutableFiles, unitOf } from './files.mjs';
import { createFingerprinter, readStrykerVersion } from './fingerprint.mjs';
import { buildFilter, recheckSelection, scanTests, selectTests } from './tests.mjs';

export const DEFAULT_MAX_FILES = 50;
/** Batch sizes are rounded up to a multiple of this when shards are balanced. */
export const WEIGHT_STEP = 25;

/**
 * Splits a unit of more than `maxFiles` files into `k = ceil(n / maxFiles)` chunks of near-equal
 * size: every chunk has `floor(n / k)` files and the first `n % k` chunks one more (7 files, cap 3: 3, 2, 2), so sizes differ by at most one and no chunk exceeds `maxFiles`. `files` is sorted. Chunk keys
 * are `<unit> [i/k]` with `i` zero-padded to the width of `k`, so key order is chunk order; every
 * chunk has `group: unit` so the shards keep the chunks of one folder together.
 */
export function splitUnit(unit, files, maxFiles) {
  const k = Math.ceil(files.length / maxFiles);
  const base = Math.floor(files.length / k);
  const extra = files.length % k;
  const width = String(k).length;
  const feature = featureOf(files[0]);
  let start = 0;
  return Array.from({ length: k }, (_, i) => {
    const end = start + base + (i < extra ? 1 : 0);
    const chunk = {
      key: `${unit} [${String(i + 1).padStart(width, '0')}/${k}]`,
      group: unit,
      feature,
      units: [unit],
      files: files.slice(start, end),
    };
    start = end;
    return chunk;
  });
}

/**
 * Batches: the units of one feature joined in sorted order up to `maxFiles`. A unit larger than the
 * cap is split into near-equal chunks (`splitUnit`) that are batches alone, and a file whose tests
 * fall back to the whole suite is a batch alone.
 * `entries` is [{ path, selection }]; returns [{ key, group?, feature, units, files }] sorted by key.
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
        batches.push(...splitUnit(unit, grouped, maxFiles));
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

const groupOf = (batch) => batch.group ?? batch.key;

/**
 * Longest-processing-time-first over rounded sizes of whole groups (the chunks of one folder are
 * one group); ties by group key, then lowest shard.
 * Returns shards: [{ index (1-based), weight, batches }]; every batch is in exactly one shard.
 */
export function assignShards(batches, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) throw new Error(`shards must be a positive integer, got ${shardCount}`);
  const shards = Array.from({ length: shardCount }, (_, i) => ({ index: i + 1, weight: 0, batches: [] }));
  const groups = new Map();
  for (const batch of batches.toSorted((a, b) => compare(a.key, b.key))) {
    const group = groupOf(batch);
    if (!groups.has(group)) groups.set(group, { key: group, files: 0, batches: [] });
    const item = groups.get(group);
    item.files += batch.files.length;
    item.batches.push(batch);
  }
  const items = [...groups.values()].map((g) => ({ ...g, weight: Math.ceil(g.files / WEIGHT_STEP) * WEIGHT_STEP }));
  items.sort((a, b) => b.weight - a.weight || compare(a.key, b.key));
  for (const item of items) {
    const target = shards.reduce((best, s) => (s.weight < best.weight ? s : best));
    target.batches.push(...item.batches);
    target.weight += item.weight;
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
