// Temp source/test trees for the planning tests.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function makeTree(files) {
  const root = mkdtempSync(join(tmpdir(), 'plan-test-'));
  for (const [path, content] of Object.entries(files)) write(root, path, content);
  return { root, write: (p, c) => write(root, p, c), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function write(root, path, content) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

export const ns = (name) => `namespace buddy.IntegrationTests.${name};\n`;
export const fact = (name) => `${ns(name)}public class T { [Fact] public void A() {} }\n`;
