#!/usr/bin/env node
// Stand-in for run-stryker.sh in batch.test.mjs. It reads the scoped config (`-f`) and writes a fake
// Stryker JSON report under `-O <dir>/reports/mutation-report.json`. Behaviour comes from environment:
//   STUB_LOG       file that gets one JSON line per call: { patterns, filter }
//   STUB_SURVIVE   comma list of file paths with one surviving mutant (line 2); it is killed when the
//                  test filter names SnapshotTests (the wider re-check), unless STUB_STILL_SURVIVES
//   STUB_NOSPAN    span patterns ({a..b}) produce an empty report (spans "did not work")
//   STUB_HANG      path prefix: a call mutating it spawns a child, writes STUB_PIDS and never ends
//   STUB_STUBBORN  with STUB_HANG: ignore SIGTERM, so only SIGKILL stops it
//   STUB_FAIL      path prefix: a call mutating it exits 1
//   STUB_EMPTY     path prefix: a call mutating it exits 3 without a report (no mutants in scope)
//   STUB_NESTED    span patterns report another, killed mutant in the span instead of the survivor
//   STUB_NOCOVERAGE  path prefix: a call mutating it reports one NoCoverage mutant (mutator "Linq", replacement
//                  "r4", line 3) in each such file, besides the usual ones
//   STUB_RECHECK_NOCOVERAGE  span patterns report the survivor itself as NoCoverage
//   STUB_HANG_RECHECK  a call with span patterns never ends
//   STUB_DELAY_MS  every call waits this long before it writes its report (slow, but it ends)
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const args = process.argv.slice(2);
const cfgFile = args[args.indexOf('-f') + 1];
const out = args[args.indexOf('-O') + 1];
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'))['stryker-config'];
const patterns = cfg.mutate.filter((m) => !m.startsWith('!'));
const filter = cfg['test-case-filter'] ?? '';
const env = process.env;
if (env.STUB_LOG) appendFileSync(env.STUB_LOG, `${JSON.stringify({ patterns, filter, coverage: cfg['coverage-analysis'], skipCheck: env.STRYKER_SKIP_INSTRUMENTED_CHECK })}\n`);

const touches = (prefix) => prefix && patterns.some((p) => p.startsWith(prefix));
if (touches(env.STUB_FAIL)) {
  console.log('stub: failing on purpose');
  process.exit(1);
}
if (touches(env.STUB_EMPTY)) process.exit(3);
if (env.STUB_DELAY_MS) await new Promise((r) => setTimeout(r, Number(env.STUB_DELAY_MS)));
if (touches(env.STUB_HANG) || (env.STUB_HANG_RECHECK && patterns.some((p) => p.includes('{')))) {
  const child = spawn('sleep', ['300'], { stdio: 'ignore' });
  writeFileSync(env.STUB_PIDS, `${process.pid} ${child.pid}`);
  if (env.STUB_STUBBORN) process.on('SIGTERM', () => {});
  setInterval(() => {}, 1000);
} else {
  const source = 'line one\nline two\nline three\n'; // line 2 starts at offset 9, "line " spans 9..14
  const survive = (env.STUB_SURVIVE ?? '').split(',').filter(Boolean);
  const location = { start: { line: 2, column: 1 }, end: { line: 2, column: 6 } };
  const files = {};
  for (const pattern of patterns) {
    const path = pattern.split('{')[0];
    const spanned = pattern.includes('{');
    if (spanned && env.STUB_NOSPAN) continue;
    const mutants = [];
    if (!spanned) mutants.push({ id: '1', mutatorName: 'Arithmetic', replacement: 'r1', status: 'Killed', location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } } });
    if (spanned && env.STUB_NESTED) {
      mutants.push({ id: '3', mutatorName: 'String', replacement: 'r3', status: 'Killed', location });
    } else if (survive.includes(path) || spanned) {
      const killed = filter.includes('SnapshotTests') && !env.STUB_STILL_SURVIVES;
      const status = spanned && env.STUB_RECHECK_NOCOVERAGE ? 'NoCoverage' : killed ? 'Killed' : 'Survived';
      mutants.push({ id: '2', mutatorName: 'Boolean', replacement: 'r2', status, location });
    }
    if (env.STUB_NOCOVERAGE && path.startsWith(env.STUB_NOCOVERAGE)) {
      mutants.push({ id: '4', mutatorName: 'Linq', replacement: 'r4', status: 'NoCoverage', location: { start: { line: 3, column: 1 }, end: { line: 3, column: 5 } } });
    }
    files[join('/proj', path)] = { language: 'cs', source, mutants };
  }
  mkdirSync(join(out, 'reports'), { recursive: true });
  writeFileSync(join(out, 'reports', 'mutation-report.json'), JSON.stringify({ schemaVersion: '1', projectRoot: '/proj', files }));
  console.log('stub: wrote report');
}
