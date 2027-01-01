// Honesty test of the accessibility check's overlays (issue #379): every dialog or popup in the
// app's templates must be opened by an overlay of accessibility/overlays.ts, or be listed in
// NOT_CHECKED with a reason. A new dialog can't ship unchecked.
//
// Needs no browser and only `node:` modules, so it runs on Node 22 and 24. It reads overlays.ts
// as text (Node 22 can't import TypeScript), so it takes each overlay's `covers` from the
// `covers: '...'` lines of that file.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'src', 'app');

// Component selector -> why no overlay opens it. Empty today: add an entry only with a reason a
// reviewer can accept (for example "only rendered for a role the demo family lacks").
const NOT_CHECKED = {};

// A dialog, a menu/popup trigger, or the backdrop every menu, dialog and picker closes on (some
// pickers have neither of the other two).
const OVERLAY_MARKER =
  /role\s*=\s*["']dialog["']|role:\s*['"]dialog['"]|aria-haspopup|<app-backdrop/;

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    return entry.isDirectory() ? walk(path) : [path];
  });
}

function coveredSelectors() {
  const source = readFileSync(join(ROOT, 'accessibility', 'overlays.ts'), 'utf8');

  return new Set([...source.matchAll(/covers:\s*'([^']+)'/g)].map((match) => match[1]));
}

function selectorOf(componentSource) {
  return componentSource.match(/selector:\s*['"]([^'"]+)['"]/)?.[1] ?? null;
}

// The component a file with a marker belongs to: the .ts file itself (inline template), or the
// .ts next to a template (`foo.html` -> `foo.ts`).
function componentFor(file) {
  const tsFile = file.endsWith('.html') ? file.replace(/\.html$/, '.ts') : file;
  const selector = selectorOf(readFileSync(tsFile, 'utf8'));

  return { tsFile, selector };
}

test('every dialog or popup in a template is covered by an overlay or explained', () => {
  const covered = coveredSelectors();
  const files = walk(APP).filter(
    (file) => (file.endsWith('.html') || file.endsWith('.ts')) && !file.endsWith('.spec.ts'),
  );
  const uncovered = [];
  let found = 0;

  for (const file of files) {
    if (!OVERLAY_MARKER.test(readFileSync(file, 'utf8'))) {
      continue;
    }

    found += 1;
    const { tsFile, selector } = componentFor(file);
    const where = relative(ROOT, file);

    if (selector === null) {
      uncovered.push(`${where}: no component selector found in ${basename(tsFile)}`);
    } else if (!covered.has(selector) && !(selector in NOT_CHECKED)) {
      uncovered.push(
        `${where}: ${selector} is in no overlay's \`covers\` (accessibility/overlays.ts) and not in NOT_CHECKED`,
      );
    }
  }

  // The scan itself must find something, or a moved folder would make this test pass on nothing.
  assert.ok(found > 0, `no template under ${relative(ROOT, APP)} has a dialog or popup marker`);
  assert.deepEqual(uncovered, []);
});

test('NOT_CHECKED entries have a reason and are not also covered', () => {
  const covered = coveredSelectors();

  for (const [selector, reason] of Object.entries(NOT_CHECKED)) {
    assert.ok(typeof reason === 'string' && reason.trim().length > 0, `${selector} has no reason`);
    assert.ok(!covered.has(selector), `${selector} is covered by an overlay, drop it here`);
  }
});

test('every overlay names a component selector that exists in the app', () => {
  const selectors = new Set(
    walk(APP)
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .map((file) => selectorOf(readFileSync(file, 'utf8')))
      .filter((selector) => selector !== null),
  );
  const missing = [...coveredSelectors()].filter((selector) => !selectors.has(selector));

  assert.deepEqual(missing, []);
});
