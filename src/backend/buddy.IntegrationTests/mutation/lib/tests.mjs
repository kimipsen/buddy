// Finds which integration tests exercise a source file. The tests' namespaces follow the source
// folders (`buddy.IntegrationTests.Features.Guardians.CreateChild`), and are read from the test
// sources, not guessed from folder names.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, featureOf } from './files.mjs';

export const TEST_NAMESPACE_ROOT = 'buddy.IntegrationTests';
/** Extra namespaces whose tests kill domain-level mutants (projections, events). */
export const SNAPSHOT_NAMESPACE = `${TEST_NAMESPACE_ROOT}.SnapshotTests`;
export const EVENT_SHAPE_NAMESPACE = `${TEST_NAMESPACE_ROOT}.EventShapeTests`;

const SKIPPED_TEST_DIRS = new Set(['bin', 'obj', 'StrykerOutput', 'mutation']);
const FILE_SCOPED = /^\s*namespace\s+([\w.]+)\s*;/m;
const TEST_ATTRIBUTE = /\[\s*(Fact|Theory)\b/;

/** Every `.cs` file of the test project (relative paths), without build output and the mutation scripts. */
export function listTestFiles(testRoot, rel = '', out = []) {
  for (const entry of readdirSync(join(testRoot, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!rel && SKIPPED_TEST_DIRS.has(entry.name)) continue;
      if (rel && (entry.name === 'bin' || entry.name === 'obj')) continue;
      listTestFiles(testRoot, child, out);
    } else if (entry.isFile() && entry.name.endsWith('.cs')) {
      out.push(child);
    }
  }
  return out.toSorted(compare);
}

/**
 * Scans the test project. Returns:
 *   namespaces: Map<namespace, string[]>  test files with `[Fact`/`[Theory` and a file-scoped namespace
 *   blockScoped: string[]   test files the scan cannot place (block-scoped namespace)
 *   noAttribute: string[]   files with a file-scoped namespace but no test attribute (base classes, helpers)
 */
export function scanTests(testRoot) {
  const namespaces = new Map();
  const blockScoped = [];
  const noAttribute = [];
  for (const path of listTestFiles(testRoot)) {
    const text = readFileSync(join(testRoot, path), 'utf8');
    const hasTests = TEST_ATTRIBUTE.test(text);
    const scoped = FILE_SCOPED.exec(text);
    if (scoped) {
      if (hasTests) {
        if (!namespaces.has(scoped[1])) namespaces.set(scoped[1], []);
        namespaces.get(scoped[1]).push(path);
      } else {
        noAttribute.push(path);
      }
    } else if (hasTests) {
      blockScoped.push(path); // block-scoped (or missing) namespace: the scan cannot place it
    }
  }
  return { namespaces, blockScoped, noAttribute };
}

export function namespaceOf(folder) {
  return folder ? `${TEST_NAMESPACE_ROOT}.${folder.split('/').join('.')}` : TEST_NAMESPACE_ROOT;
}

/** The test folder (relative to the test root) of a namespace. */
export function folderOfNamespace(ns) {
  return ns === TEST_NAMESPACE_ROOT ? '' : ns.slice(TEST_NAMESPACE_ROOT.length + 1).split('.').join('/');
}

/** True when some test lives in the namespace or below it (the filter matches sub-namespaces too). */
export function hasTests(index, ns) {
  for (const n of index.namespaces.keys()) if (n === ns || n.startsWith(`${ns}.`)) return true;
  return false;
}

/** Folders from the file's own folder up to its feature folder, inclusive. */
export function candidateFolders(path) {
  const feature = featureOf(path);
  if (feature === '.') return [];
  const segments = path.split('/').slice(0, -1);
  const out = [];
  while (segments.length) {
    const folder = segments.join('/');
    out.push(folder);
    if (folder === feature) break;
    segments.pop();
  }
  return out;
}

const underFolder = (file, folder) => file.startsWith(`${folder}/`);

function suiteNote(index, folders) {
  const block = index.blockScoped.filter((f) => folders.some((d) => underFolder(f, d)));
  const bare = index.noAttribute.filter((f) => folders.some((d) => underFolder(f, d)));
  const notes = [];
  if (block.length) notes.push(`${block.length} test file(s) with a block-scoped namespace cannot be placed`);
  if (bare.length) notes.push(`${bare.length} file(s) without [Fact]/[Theory] in their own text (test base class or helper?) are not counted`);
  return notes.length ? ` (${notes.join('; ')})` : '';
}

/**
 * First-pass selection of a source file: the first folder from its own up to its feature that has
 * tests, else the whole suite. Returns { kind: own|parent|feature|suite, namespaces, folders, reason }.
 */
export function selectTests(path, index) {
  const candidates = candidateFolders(path);
  const feature = featureOf(path);
  for (const [i, folder] of candidates.entries()) {
    const ns = namespaceOf(folder);
    if (!hasTests(index, ns)) continue;
    const kind = folder === feature && i > 0 ? 'feature' : folder === feature ? 'own' : i === 0 ? 'own' : 'parent';
    const reason =
      i === 0
        ? `tests found in its own folder (${ns})`
        : `no tests in ${namespaceOf(candidates[0])}; using ${kind === 'feature' ? "the feature's" : "a parent folder's"} ${ns}`;
    return { kind, namespaces: [ns], folders: [folder], reason };
  }
  const where = candidates.length ? candidates.map(namespaceOf).join(', ') : 'a root file';
  return {
    kind: 'suite',
    namespaces: [],
    folders: [],
    reason: `no tests under ${where}; whole suite${suiteNote(index, candidates)}`,
  };
}

/**
 * Wider selection for the survivor re-check. A `Features/<Domain>` file gets the feature's
 * namespace plus the snapshot and event-shape tests; anything else is shared code, so the whole suite.
 */
export function recheckSelection(path, index) {
  const feature = featureOf(path);
  if (!path.startsWith('Features/') || feature === 'Features') {
    return { kind: 'suite', namespaces: [], added: [], reason: 'shared code outside Features; whole suite' };
  }
  const ns = namespaceOf(feature);
  if (!hasTests(index, ns)) {
    return { kind: 'suite', namespaces: [], added: [], reason: `no tests under ${ns}; whole suite` };
  }
  const added = [SNAPSHOT_NAMESPACE, EVENT_SHAPE_NAMESPACE].filter((n) => hasTests(index, n));
  return {
    kind: 'feature',
    namespaces: [ns, ...added],
    added,
    reason: `feature tests ${ns} plus ${added.join(', ') || 'nothing'}`,
  };
}

/** VSTest filter: `FullyQualifiedName~ns.|...` (trailing dot so `CreateChild` skips `CreateChildren`).
 * Empty string means no filter, the whole suite. Returns '' when any selection is the whole suite. */
export function buildFilter(selections) {
  if (selections.some((s) => s.kind === 'suite')) return '';
  const all = new Set(selections.flatMap((s) => s.namespaces));
  return [...all].toSorted(compare).map((ns) => `FullyQualifiedName~${ns}.`).join('|');
}
