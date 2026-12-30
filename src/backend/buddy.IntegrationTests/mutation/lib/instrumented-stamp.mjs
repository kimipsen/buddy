#!/usr/bin/env node
// The stamp of check-instrumented.sh: a sha1 over every input that can change whether the instrumented
// assembly passes the suite with no mutant active. With `--if-stale` the check exits 0 at once when the
// stamp it saved last time still equals this one.
//
// Inputs (paths relative to the backend root, sorted, each as `path NUL sha1(content)`):
//  - every `*.cs` and `*.csproj` of `buddy` and `buddy.IntegrationTests`, and every `Directory.Build.*`
//    in them, without `obj/`, `bin/` and `Internal/Generated` (committed Wolverine code, left out as the
//    plan for the batches leaves it out: it is generated from the `.cs` files that are in the stamp);
//  - `Directory.Build.*` and `Directory.Packages.props` of the backend root, `dotnet-tools.json`,
//    `buddy.IntegrationTests/stryker-config.json`, and `global.json` of the repository root (one level
//    up from `src/`);
//  - the test project's copied settings files (`Fixtures/TestRealm.json`, `Features/Mcp/Golden/*.json`,
//    `EventShapeTests/GoldenFiles/**/*.json`: the `CopyToOutputDirectory` items of its csproj);
//  - CHECK_VERSION below.
//
// Usage: node mutation/lib/instrumented-stamp.mjs [--backend-root DIR] [--repo-root DIR]   (prints the sha1)
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Bump it when check-instrumented.sh changes in a way that makes an earlier "ok" stamp untrustworthy. */
export const CHECK_VERSION = 'instrumented-check-v1';

const PROJECTS = ['buddy', 'buddy.IntegrationTests'];
const SKIPPED_DIRS = new Set(['obj', 'bin', 'node_modules', 'StrykerOutput']);
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
const posix = (p) => p.split('\\').join('/');

function walk(dir, visit) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) walk(full, visit);
    } else visit(full);
  }
}

const isGenerated = (rel) => rel.includes('/Internal/Generated/');
const isSource = (name) => name.endsWith('.cs') || name.endsWith('.csproj') || name.startsWith('Directory.Build.');
const isSetting = (rel) => /^buddy\.IntegrationTests\/(Fixtures\/TestRealm\.json|Features\/Mcp\/Golden\/[^/]+\.json|EventShapeTests\/GoldenFiles\/.+\.json)$/.test(rel);

/** Relative paths (posix, from `backendRoot`) of every file the stamp covers, sorted. */
export function stampFiles(backendRoot, repoRoot = resolve(backendRoot, '../..')) {
  const files = new Map(); // relative path -> absolute path
  for (const project of PROJECTS) {
    const dir = join(backendRoot, project);
    if (!existsSync(dir)) continue;
    walk(dir, (full) => {
      const rel = posix(relative(backendRoot, full));
      const name = full.slice(full.lastIndexOf('/') + 1);
      if (isGenerated(rel)) return;
      if (isSource(name) || isSetting(rel)) files.set(rel, full);
    });
  }
  for (const name of readdirSync(backendRoot)) {
    if (name.startsWith('Directory.Build.') || name === 'Directory.Packages.props' || name === 'dotnet-tools.json') files.set(name, join(backendRoot, name));
  }
  const stryker = join(backendRoot, 'buddy.IntegrationTests', 'stryker-config.json');
  if (existsSync(stryker)) files.set('buddy.IntegrationTests/stryker-config.json', stryker);
  const globalJson = join(repoRoot, 'global.json');
  if (existsSync(globalJson) && statSync(globalJson).isFile()) files.set('<repo>/global.json', globalJson);
  return [...files.keys()].sort().map((rel) => ({ rel, full: files.get(rel) }));
}

/** The stamp: sha1 over CHECK_VERSION and `path NUL sha1(content)` of every covered file. */
export function computeStamp(backendRoot, repoRoot) {
  const h = createHash('sha1');
  h.update(`${CHECK_VERSION}\n`);
  for (const { rel, full } of stampFiles(backendRoot, repoRoot)) h.update(`${rel}\0${sha1(readFileSync(full))}\n`);
  return h.digest('hex');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const here = dirname(fileURLToPath(import.meta.url));
  const backendRoot = resolve(flag('--backend-root') ?? join(here, '../../..'));
  const repoRoot = resolve(flag('--repo-root') ?? join(backendRoot, '../..'));
  console.log(computeStamp(backendRoot, repoRoot));
}
