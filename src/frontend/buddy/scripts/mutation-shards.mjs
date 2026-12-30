// Divides the files of the nightly frontend mutation run over parallel jobs.
//
// Every job runs this on its own checkout with the same input, so the division
// must be a pure function of the (path, weight) pairs and independent of input
// order: identical in every job.
//
// CLI:  node scripts/mutation-shards.mjs --shard N --shards M
//       reads `path<TAB>weight` lines on stdin and prints the paths of shard N.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Greedy largest-first division of weighted items over `shardCount` shards.
 *
 * Items are taken heaviest first (ties by path) and each goes to the shard with
 * the least weight so far (lowest shard number on a tie). Returns an array of
 * `shardCount` path lists; `result[i]` is shard `i + 1`, sorted by path.
 *
 * @param {{ path: string, weight: number }[]} items
 * @param {number} shardCount
 * @returns {string[][]}
 */
export function assignShards(items, shardCount) {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`shardCount must be a positive integer, got ${shardCount}`);
  }
  const seen = new Set();
  for (const { path, weight } of items) {
    if (typeof path !== 'string' || path === '') {
      throw new Error(`Invalid path: ${JSON.stringify(path)}`);
    }
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) {
      throw new Error(`Invalid weight for ${path}: ${weight}`);
    }
    if (seen.has(path)) {
      throw new Error(`Duplicate path: ${path}`);
    }
    seen.add(path);
  }

  const ordered = [...items].sort((a, b) => b.weight - a.weight || compareText(a.path, b.path));
  const loads = new Array(shardCount).fill(0);
  const shards = Array.from({ length: shardCount }, () => []);
  for (const { path, weight } of ordered) {
    let target = 0;
    for (let i = 1; i < shardCount; i++) {
      if (loads[i] < loads[target]) target = i;
    }
    loads[target] += weight;
    shards[target].push(path);
  }
  return shards.map((paths) => paths.sort(compareText));
}

/** Code-unit comparison, so the order does not depend on the locale. */
function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Parses `path<TAB>weight` lines; blank lines are ignored.
 *
 * @param {string} text
 * @returns {{ path: string, weight: number }[]}
 */
export function parseItems(text) {
  const items = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const tab = line.lastIndexOf('\t');
    if (tab < 0) throw new Error(`Expected "path<TAB>weight", got: ${line}`);
    const raw = line.slice(tab + 1).trim();
    items.push({
      path: line.slice(0, tab),
      weight: raw === '' ? Number.NaN : Number(raw),
    });
  }
  return items;
}

/**
 * @param {string[]} argv
 * @returns {{ shard: number, shards: number }}
 */
export function parseArgs(argv) {
  const values = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    if (name !== '--shard' && name !== '--shards') {
      throw new Error(`Unknown argument: ${name}`);
    }
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${name}`);
    values[name.slice(2)] = argv[i + 1];
  }
  const shard = Number(values.shard);
  const shards = Number(values.shards);
  if (!Number.isInteger(shards) || shards < 1) {
    throw new Error('--shards must be a positive integer');
  }
  if (!Number.isInteger(shard) || shard < 1 || shard > shards) {
    throw new Error(`--shard must be an integer from 1 to ${shards}`);
  }
  return { shard, shards };
}

function main() {
  try {
    const { shard, shards } = parseArgs(process.argv.slice(2));
    const items = parseItems(readFileSync(0, 'utf8'));
    const paths = assignShards(items, shards)[shard - 1];
    if (paths.length > 0) process.stdout.write(paths.join('\n') + '\n');
  } catch (error) {
    console.error(`mutation-shards: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
