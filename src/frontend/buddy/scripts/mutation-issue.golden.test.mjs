// Golden test: pins the complete frontend output of buildIssues (every group
// body and the full body) for a fixed report, so refactors of the body
// rendering (scope support, #431) cannot change a single byte of it.
// Regenerate the stored strings on purpose with: UPDATE_GOLDEN=1 npm run test:scripts
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildIssues } from './mutation-issue.mjs';

const GOLDEN = fileURLToPath(new URL('./mutation-issue.golden.json', import.meta.url));

const location = (line) => ({ start: { line, column: 1 }, end: { line, column: 5 } });
const mutant = (
  id,
  status,
  line,
  mutatorName = 'ConditionalExpression',
  replacement = 'false',
) => ({
  id: String(id),
  mutatorName,
  status,
  replacement,
  location: location(line),
});
const source = (lines) =>
  Array.from({ length: lines }, (_, i) => (i % 3 === 0 ? 'true && x;' : 'a`b` + c;')).join('\n');

function fileWith(survivors, extra = []) {
  const mutants = [mutant('k1', 'Killed', 1), mutant('t1', 'Timeout', 1)];
  for (let i = 0; i < survivors; i++)
    mutants.push(
      mutant(
        i,
        i % 2 ? 'NoCoverage' : 'Survived',
        (i % 40) + 1,
        i % 2 ? 'StringLiteral' : 'ConditionalExpression',
        i % 5 === 0 ? '' : 'false',
      ),
    );
  return { source: source(40), mutants: [...mutants, ...extra] };
}

const A = 'src/app/core/a.ts';
const B = 'src/app/core/b.ts';
const C = 'src/app/core/c.ts';
const D = 'src/app/features/x/d.ts';
const E = 'src/app/features/y/e.ts';
const ROOT = 'src/app/app.ts';

const REPORT = {
  files: {
    [A]: fileWith(3),
    [B]: fileWith(120),
    [C]: fileWith(4, [mutant('ce', 'CompileError', 2)]),
    [D]: fileWith(5),
    [E]: fileWith(2),
    [ROOT]: fileWith(1),
  },
};

const BASE = {
  repo: 'kimipsen/buddy',
  sha: '0123456789abcdef0123456789abcdef01234567',
  runId: '42',
};

const CASES = {
  plain: { ...BASE },
  'no-links': {},
  'stale-and-untested': {
    ...BASE,
    stale: new Set([C, E]),
    untested: new Set(['src/app/core/z1.ts', 'src/app/features/x/z2.ts']),
  },
  cut: { ...BASE, maxChars: 3000 },
  'cut-with-stale': { ...BASE, maxChars: 3000, stale: new Set([A]) },
};

const snapshot = () =>
  Object.fromEntries(
    Object.entries(CASES).map(([name, opts]) => {
      const { full, groups, score, total } = buildIssues(REPORT, opts);
      return [
        name,
        { score, total, full, groups: groups.map((g) => ({ key: g.key, body: g.body })) },
      ];
    }),
  );

if (process.env.UPDATE_GOLDEN === '1')
  writeFileSync(GOLDEN, `${JSON.stringify(snapshot(), null, 2)}\n`);

const expected = JSON.parse(readFileSync(GOLDEN, 'utf8'));
const actual = snapshot();

for (const name of Object.keys(CASES)) {
  test(`golden: ${name} output is byte-identical`, () => {
    assert.deepEqual(actual[name], expected[name]);
  });
}

test('golden: the fixture covers the outdated note and the cut path', () => {
  assert.match(actual['stale-and-untested'].groups.map((g) => g.body).join('\n'), /> \[!NOTE\]/);
  assert.match(
    actual.cut.groups.map((g) => g.body).join('\n'),
    /more findings of this file are in/,
  );
  assert.ok(actual.cut.groups.every((g) => g.body.length <= 3000));
  assert.ok(actual.plain.groups.some((g) => g.body.length > 3000));
});
