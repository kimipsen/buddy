// Lists the backend source files that mutation testing covers, and groups them into units and
// features. All paths are POSIX-style and relative to the source root (`src/backend/buddy`).
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** A path is mutable when it is a hand-written `.cs` file; the excludes mirror stryker-config.json
 * plus `Internal/Generated` (committed Wolverine output). */
export function isMutable(path) {
  const p = path.split('\\').join('/');
  if (!p.endsWith('.cs')) return false;
  if (p.endsWith('.Designer.cs') || p.endsWith('.g.cs')) return false;
  const segments = p.split('/');
  if (segments.includes('obj') || segments.includes('bin')) return false;
  if (p === 'Internal/Generated' || p.startsWith('Internal/Generated/') || p.includes('/Internal/Generated/')) return false;
  return true;
}

function walk(root, rel, out) {
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === 'obj' || entry.name === 'bin') continue;
      walk(root, child, out);
    } else if (entry.isFile() && isMutable(child)) {
      out.push(child);
    }
  }
}

/** Sorted relative paths of every mutable file under the source root. */
export function listMutableFiles(sourceRoot) {
  const out = [];
  walk(sourceRoot, '', out);
  return out.toSorted(compare);
}

export function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The feature of a file: `Features/<Domain>`, `Common/<X>`, otherwise the top folder (`Email`,
 * `Serialization`), and `.` for root files such as `Program.cs`.
 */
export function featureOf(path) {
  const s = path.split('/');
  if (s.length === 1) return '.';
  if (s[0] === 'Features' || s[0] === 'Common') return s.length >= 3 ? `${s[0]}/${s[1]}` : s[0];
  return s[0];
}

/**
 * The unit of a file: the use-case folder `Features/<Domain>/<UseCase>` (deeper folders belong to
 * their use case), the loose files of a domain folder, or the feature itself outside `Features`.
 */
export function unitOf(path) {
  const s = path.split('/');
  if (s[0] === 'Features' && s.length >= 4) return `Features/${s[1]}/${s[2]}`;
  return featureOf(path);
}

/** Groups paths by `keyOf`, keys and members sorted. */
export function groupBy(paths, keyOf) {
  const groups = new Map();
  for (const path of paths.toSorted(compare)) {
    const key = keyOf(path);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(path);
  }
  return new Map([...groups].toSorted(([a], [b]) => compare(a, b)));
}
