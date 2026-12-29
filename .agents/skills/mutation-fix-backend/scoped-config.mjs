#!/usr/bin/env node
// Writes a copy of buddy.IntegrationTests/stryker-config.json whose "mutate"
// list is limited to the given files/globs, with the Json reporter added (the
// checked-in config has only Progress/Html/cleartext) and an absolute solution
// path so the copy can live outside the repo (e.g. the scratchpad).
//
// Stryker.NET 4.16 ignored --mutate on the CLI when the config file sets "mutate"; on 5.2.0
// (re-verified 2026-12-29) the CLI --mutate wins. Scoping still goes through a separate config
// passed with -f instead of editing the checked-in file, because it also adds the Json reporter.
// The mutation-testing workflow (.github/workflows/mutation-testing.yml) calls this script too.
//
// Usage (from src/backend/buddy.IntegrationTests):
//   node ../../../.agents/skills/mutation-fix-backend/scoped-config.mjs --out <file.json> [--concurrency N]
//        [--test-filter <vstest expression>] <glob-or-file> ...
// --test-filter sets "test-case-filter" (a VSTest expression such as FullyQualifiedName~ns.|FullyQualifiedName~ns2.).
// It is optional; without it the config is what it always was. The nightly batch CLI (mutation/batch.mjs) uses it.
// A non-empty --test-filter also sets "coverage-analysis" to "off": with perTest, Stryker reported
// NoCoverage, and so never tested, mutants that the filtered tests do kill (#361). Without the flag,
// or with an empty filter, "coverage-analysis" stays "perTest" as in the checked-in config.
// There is no --output flag: Stryker.NET 5.2.0 rejects "output-path" in the config file ("allowed keys ..."),
// so where reports go can only be set on the Stryker command line (`-O <dir>`), which batch.mjs does.
// Paths are relative to src/backend/buddy (the project under test), e.g.
//   Features/Guardians/CreateChild/**/*.cs  or  Features/Guardians/CreateChild/CreateChild.Handler.cs
// A leading "buddy/" or "src/backend/buddy/" is stripped.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const take = (name, fallback) => {
  const i = args.indexOf(name);
  if (i === -1) return fallback;
  return args.splice(i, 2)[1];
};
const out = take('--out', undefined);
const concurrency = take('--concurrency', undefined);
const testFilter = take('--test-filter', undefined);
const globs = args
  .flatMap((a) => a.split(','))
  .filter(Boolean)
  .map((a) => a.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^(src\/backend\/)?buddy\//, ''));

if (!out || !globs.length) {
  console.error('Usage: scoped-config.mjs --out <file.json> [--concurrency N] [--test-filter <expr>] <glob-or-file> ...');
  process.exit(2);
}

const base = JSON.parse(readFileSync('stryker-config.json', 'utf8'));
const cfg = base['stryker-config'];
const excludes = (cfg.mutate ?? []).filter((m) => m.startsWith('!'));
cfg.mutate = [...globs, ...excludes];
cfg.solution = resolve(cfg.solution ?? '../backend.slnx');
const reporters = new Set((cfg.reporters ?? []).map((r) => r.toLowerCase()));
cfg.reporters = [...(cfg.reporters ?? []), ...(reporters.has('json') ? [] : ['Json'])];
if (concurrency) cfg.concurrency = Number(concurrency);
if (testFilter !== undefined) cfg['test-case-filter'] = testFilter;
// perTest coverage wrongly reports NoCoverage (#361); an empty filter keeps the config's own mode, because
// testing every mutant against the whole suite takes far too long.
if (testFilter) cfg['coverage-analysis'] = 'off';

writeFileSync(out, `${JSON.stringify(base, null, 2)}\n`);
console.log(`Wrote ${out}: mutate ${JSON.stringify(cfg.mutate)}, concurrency ${cfg.concurrency}`);
