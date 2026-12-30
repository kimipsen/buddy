#!/usr/bin/env node
// Static check that no Marten query statement is left for Stryker to mutate.
//
//   node check-marten-queries.mjs [--root DIR]
//
//   --root DIR   the backend source root (default: src/backend/buddy next to this script's project)
//
// Prints each unprotected statement as `file:line  statement head`; exit 1 when there is one (or an
// unbalanced `Stryker disable/restore all`). The rules and their limit are in lib/marten-queries.mjs.
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failed, formatReport, scanTree } from './lib/marten-queries.mjs';

function main(argv) {
  let root = resolve(dirname(fileURLToPath(import.meta.url)), '../../buddy');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = resolve(argv[++i]);
    else {
      console.error('usage: check-marten-queries.mjs [--root DIR]');
      return 2;
    }
  }
  const result = scanTree(root);
  console.log(formatReport(result, (p) => relative(process.cwd(), join(root, p)).split('\\').join('/')));
  return failed(result) ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
