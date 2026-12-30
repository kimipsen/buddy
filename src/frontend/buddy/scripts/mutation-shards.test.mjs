import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assignShards, parseArgs, parseItems } from './mutation-shards.mjs';

const SCRIPT = fileURLToPath(new URL('./mutation-shards.mjs', import.meta.url));

/** ~150 files with uneven, deterministic weights (a few very large ones). */
function makeItems(count = 150) {
  return Array.from({ length: count }, (_, i) => ({
    path: `src/app/f${String(i).padStart(3, '0')}.ts`,
    weight: ((i * 7919) % 997) + (i % 17 === 0 ? 4000 : 1),
  }));
}

function shuffled(items) {
  const copy = [...items];
  let seed = 42;
  for (let i = copy.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = seed % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const weightOf = (items) => new Map(items.map((i) => [i.path, i.weight]));
const sum = (paths, weights) => paths.reduce((total, p) => total + weights.get(p), 0);

for (const shardCount of [1, 2, 3, 8, 13]) {
  test(`every file is in exactly one of ${shardCount} shards`, () => {
    const items = makeItems();
    const shards = assignShards(items, shardCount);
    assert.equal(shards.length, shardCount);
    const all = shards.flat();
    assert.equal(all.length, items.length);
    assert.deepEqual([...all].sort(), items.map((i) => i.path).sort());
  });

  test(`the result for ${shardCount} shards ignores input order`, () => {
    const items = makeItems();
    assert.deepEqual(assignShards(shuffled(items), shardCount), assignShards(items, shardCount));
  });

  test(`${shardCount} shards: heaviest is at most the average plus the largest weight`, () => {
    const items = makeItems();
    const weights = weightOf(items);
    const total = items.reduce((t, i) => t + i.weight, 0);
    const largest = Math.max(...items.map((i) => i.weight));
    for (const paths of assignShards(items, shardCount)) {
      assert.ok(sum(paths, weights) <= total / shardCount + largest);
    }
  });

  test(`${shardCount} shards: each shard is sorted by path`, () => {
    for (const paths of assignShards(makeItems(), shardCount)) {
      assert.deepEqual(paths, [...paths].sort());
    }
  });
}

test('more shards than files gives empty shards', () => {
  const items = makeItems(3);
  const shards = assignShards(items, 5);
  assert.equal(shards.length, 5);
  assert.equal(shards.flat().length, 3);
  assert.equal(shards.filter((s) => s.length === 0).length, 2);
});

test('no files gives only empty shards', () => {
  assert.deepEqual(assignShards([], 3), [[], [], []]);
});

test('balances by weight, not by file count', () => {
  const items = [
    { path: 'big.ts', weight: 100 },
    { path: 'a.ts', weight: 10 },
    { path: 'b.ts', weight: 10 },
    { path: 'c.ts', weight: 10 },
    { path: 'd.ts', weight: 10 },
    { path: 'e.ts', weight: 10 },
    { path: 'f.ts', weight: 10 },
    { path: 'g.ts', weight: 10 },
    { path: 'h.ts', weight: 10 },
    { path: 'i.ts', weight: 10 },
    { path: 'j.ts', weight: 10 },
  ];
  const [first, second] = assignShards(items, 2);
  // Splitting by count (6/5 files) would give 150 vs 50; by weight it is 100 vs 100.
  assert.deepEqual(first, ['big.ts']);
  assert.equal(second.length, 10);
});

test('a tie goes to the lowest shard number, and equal weights break by path', () => {
  const shards = assignShards(
    [
      { path: 'b.ts', weight: 5 },
      { path: 'a.ts', weight: 5 },
      { path: 'c.ts', weight: 5 },
    ],
    2,
  );
  assert.deepEqual(shards, [['a.ts', 'c.ts'], ['b.ts']]);
});

test('zero weights are allowed', () => {
  const shards = assignShards(
    [
      { path: 'a.ts', weight: 0 },
      { path: 'b.ts', weight: 0 },
    ],
    2,
  );
  assert.equal(shards.flat().length, 2);
});

test('invalid arguments throw', () => {
  const ok = [{ path: 'a.ts', weight: 1 }];
  for (const bad of [0, -1, 1.5, Number.NaN, '2', undefined]) {
    assert.throws(() => assignShards(ok, bad), /shardCount/);
  }
  for (const weight of [-1, Number.NaN, Infinity, '3', undefined]) {
    assert.throws(() => assignShards([{ path: 'a.ts', weight }], 2), /weight/);
  }
  assert.throws(() => assignShards([{ path: '', weight: 1 }], 2), /path/);
  assert.throws(
    () =>
      assignShards(
        [
          { path: 'a.ts', weight: 1 },
          { path: 'a.ts', weight: 2 },
        ],
        2,
      ),
    /Duplicate path: a\.ts/,
  );
});

test('parseItems reads path<TAB>weight lines and skips blank ones', () => {
  assert.deepEqual(parseItems('a.ts\t10\n\nb c.ts\t3\r\n'), [
    { path: 'a.ts', weight: 10 },
    { path: 'b c.ts', weight: 3 },
  ]);
  assert.throws(() => parseItems('no-tab-here'), /path<TAB>weight/);
  assert.ok(Number.isNaN(parseItems('a.ts\t')[0].weight));
});

test('parseArgs validates --shard and --shards', () => {
  assert.deepEqual(parseArgs(['--shard', '2', '--shards', '3']), {
    shard: 2,
    shards: 3,
  });
  assert.deepEqual(parseArgs(['--shards', '3', '--shard', '3']), {
    shard: 3,
    shards: 3,
  });
  assert.throws(() => parseArgs(['--shard', '4', '--shards', '3']), /--shard/);
  assert.throws(() => parseArgs(['--shard', '0', '--shards', '3']), /--shard/);
  assert.throws(() => parseArgs(['--shard', '1']), /--shards/);
  assert.throws(() => parseArgs(['--shards', '0']), /--shards/);
  assert.throws(() => parseArgs(['--shard', '1', '--shards']), /Missing value/);
  assert.throws(() => parseArgs(['--nope', '1']), /Unknown argument/);
});

function runCli(args, input) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    input,
    encoding: 'utf8',
  });
}

test('the CLI prints the files of one shard, one per line', () => {
  const items = makeItems(20);
  const input = items.map((i) => `${i.path}\t${i.weight}`).join('\n') + '\n';
  const expected = assignShards(items, 3);
  const printed = [1, 2, 3].map((n) => {
    const result = runCli(['--shard', String(n), '--shards', '3'], input);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.split('\n').filter(Boolean);
  });
  assert.deepEqual(printed, expected);
});

test('the CLI prints nothing for an empty shard', () => {
  const result = runCli(['--shard', '2', '--shards', '2'], 'a.ts\t1\n');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
});

test('the CLI exits non-zero with a message on bad input', () => {
  const badShard = runCli(['--shard', '5', '--shards', '2'], '');
  assert.equal(badShard.status, 1);
  assert.match(badShard.stderr, /mutation-shards: --shard/);
  const badLine = runCli(['--shard', '1', '--shards', '2'], 'a.ts\tabc\n');
  assert.equal(badLine.status, 1);
  assert.match(badLine.stderr, /weight/);
  const duplicate = runCli(['--shard', '1', '--shards', '2'], 'a.ts\t1\na.ts\t2\n');
  assert.equal(duplicate.status, 1);
  assert.match(duplicate.stderr, /Duplicate path/);
});
