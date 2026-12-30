// Fingerprints decide whether a file must be tested again: sha1 over the source file, the `.cs`
// files of its first-pass test folders, the pinned dotnet-stryker version and COVERAGE_RULES.
//
// Deliberately not part of it: shared fixtures (`Fixtures/`), the production code a file depends
// on, and the extra tests of the survivor re-check. `--reset` or a Stryker bump forces a full pass.
//
// COVERAGE_RULES names how a run's coverage analysis is chosen (`off` for a test-filtered run, see
// scoped-config.mjs) and how its NoCoverage mutants are counted (results.mjs). Bump it when either
// changes: results recorded under the old rules then read as stale (`--status`, `--rerun-changed`).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare } from './files.mjs';
import { listTestFiles } from './tests.mjs';

/** The rules a result was produced under. Part of every fingerprint. */
// v2: results recorded after the Marten queries were protected from Stryker (#366).
export const COVERAGE_RULES = 'off-with-filter-v2';

const sha1 = (...parts) => {
  const h = createHash('sha1');
  for (const p of parts) h.update(p).update('\0');
  return h.digest('hex');
};

/** Reads the `dotnet-stryker` version from `dotnet-tools.json`. Throws when it is missing. */
export function readStrykerVersion(toolsJsonPath) {
  const version = JSON.parse(readFileSync(toolsJsonPath, 'utf8'))?.tools?.['dotnet-stryker']?.version;
  if (!version) throw new Error(`dotnet-stryker is not pinned in ${toolsJsonPath}`);
  return version;
}

/**
 * Builds `fingerprint(path, selection)` (12 hex chars). `coverageRules` is injectable so a test can
 * show that two rule sets give two fingerprints. Test folder hashes are cached, because many
 * files share a selection. A whole-suite selection hashes every test file except `Fixtures/`.
 */
export function createFingerprinter({ sourceRoot, testRoot, strykerVersion, coverageRules = COVERAGE_RULES }) {
  const testFiles = listTestFiles(testRoot);
  const cache = new Map();

  const hashTests = (folders) => {
    const key = folders.join('|');
    if (cache.has(key)) return cache.get(key);
    const files = testFiles.filter((f) =>
      folders.length === 0 ? !f.startsWith('Fixtures/') : folders.some((d) => f.startsWith(`${d}/`)),
    );
    const parts = files.toSorted(compare).flatMap((f) => [f, readFileSync(join(testRoot, f), 'utf8')]);
    const hash = sha1(...parts);
    cache.set(key, hash);
    return hash;
  };

  return (path, selection) =>
    sha1(strykerVersion, coverageRules, readFileSync(join(sourceRoot, path), 'utf8'), hashTests(selection.folders ?? [])).slice(0, 12);
}
