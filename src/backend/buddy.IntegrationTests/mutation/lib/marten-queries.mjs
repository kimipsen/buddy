// Static scan: every statement that hands an expression tree to Marten must sit inside a
// `// Stryker disable all` ... `// Stryker restore all` pair (or a file-wide disable).
//
// Why: Stryker rewrites `a == b` into `IsActive(n) ? a != b : a == b`. Inside a Marten LINQ query that
// is an expression tree Marten cannot translate, so the suite fails for every mutant of that query and
// those failures are counted as kills (false kills). The comment keeps Stryker out of the query.
//
// What a hit is (see `PATTERNS`):
//   error   `.Query<`, `QueryAllRawEvents`, `QueryRawEventDataOnly`, `DeleteWhere`
//   review  a parameter of type `Expression<Func<`, mostly a FluentValidation rule or a query helper;
//           a human decides, so it is listed but does not fail the scan. `ALLOW_LIST` names the files
//           where it is known to be fine.
//   error   also: a call, anywhere, of a method that declares such a parameter (a query helper, found by
//           name in the files outside `ALLOW_LIST`), when the call passes a lambda. The lambda is written
//           at the call site, so that is where Stryker rewrites it, not in the helper's query. Found by
//           the instrumented-assembly check (S4): the erasure helpers `EraseInvitesAsync(..., d => ...)`
//           and `RewriteInvitesAsync(d => ..., ...)` were unprotected at their call sites.
//
// Rules (settled by the instrumented-assembly spike, docs/backend/analysis/mutation-testing-strategy.md):
//   - A statement is protected when `// Stryker disable all` precedes it with no `// Stryker restore all`
//     in between. A restore that is the last thing before a `}` simply ends the range.
//   - A `disable all` in the file header (before the first line of code) with no restore after it is
//     file-wide. That counts as protected but is printed on its own so a reviewer sees it.
//   - A `disable all` that is never restored (other than file-wide), and a `restore all` with nothing to
//     restore, fail the scan.
//
// Limit: this scan only knows the patterns above and reads lines, not C#. A query written some other way
// (a helper that returns `IQueryable`, a new Marten API) is not found. The dynamic check, which runs the
// whole suite once against the instrumented assembly (`instrumented-check`, slice s4), is the ground truth.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listMutableFiles } from './files.mjs';

export const PATTERNS = [
  { kind: 'error', re: /\.Query</ },
  { kind: 'error', re: /\bQueryAllRawEvents\b/ },
  { kind: 'error', re: /\bQueryRawEventDataOnly\b/ },
  { kind: 'error', re: /\bDeleteWhere\b/ },
  { kind: 'review', re: /\bExpression<\s*Func</ },
];

/** Files whose `Expression<Func<` is not a Marten query. Paths are relative to the source root. */
export const ALLOW_LIST = {
  'Common/Validation/DateRangeRules.cs': 'FluentValidation property selectors (`Expression<Func<T, TProperty>>`), no Marten query',
  'Features/SleepDiaries/ShiftSleepEntryDates/ShiftSleepEntryDatesCommand.cs': 'FluentValidation property selector in the command validator, no Marten query',
};

const DISABLE = /^\s*\/\/\s*Stryker\s+disable\s+all\b(.*)$/;
const RESTORE = /^\s*\/\/\s*Stryker\s+restore\s+all\b/;
const HEAD_MAX = 100;

/**
 * The code of each line: comments removed and string contents emptied, so a pattern inside a comment or
 * a string is not a hit. Handles `//`, block comments across lines and plain/verbatim/interpolated
 * strings on one line; raw string literals are not handled (the backend has none around queries).
 */
function codeLines(lines) {
  let inBlock = false;
  return lines.map((line) => {
    let out = '';
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      const next = line[i + 1];
      if (inBlock) {
        if (c === '*' && next === '/') { inBlock = false; i++; }
        continue;
      }
      if (c === '/' && next === '/') break;
      if (c === '/' && next === '*') { inBlock = true; i++; continue; }
      if (c === '"' || (c === '$' && next === '"') || (c === '@' && next === '"')) {
        let j = i;
        let verbatim = false;
        while (line[j] === '$' || line[j] === '@') { verbatim ||= line[j] === '@'; j++; }
        out += '""';
        for (j++; j < line.length; j++) {
          if (line[j] === '\\' && !verbatim) j++;
          else if (line[j] === '"') {
            if (verbatim && line[j + 1] === '"') j++;
            else break;
          }
        }
        i = j;
        continue;
      }
      out += c;
    }
    return out;
  });
}

const isHeaderLine = (code) => /^\s*$/.test(code) || /^\s*using\b/.test(code) || /^\s*#/.test(code) || /^\s*namespace\s+[\w.]+\s*;\s*$/.test(code) || /^\s*extern\s+alias\b/.test(code);

/** A line after which a new statement (or member) starts. */
function endsStatement(code) {
  const t = code.trim();
  return t.endsWith(';') || t.endsWith('{') || t.endsWith('}') || /^\[.*\]$/.test(t) || t.startsWith('#') || /^(case\b.*|default):$/.test(t);
}

/** First line (0-based) of the statement or declaration that contains line `i`. */
function statementStart(code, i) {
  let start = i;
  for (let j = i - 1; j >= 0; j--) {
    if (code[j].trim() === '') continue;
    if (endsStatement(code[j])) break;
    start = j;
  }
  return start;
}

/** Last line (0-based) of the statement that contains line `i`: the first line from `i` that ends one. */
function statementEnd(code, i) {
  for (let j = i; j < code.length; j++) if (endsStatement(code[j])) return j;
  return code.length - 1;
}

/**
 * Names of the methods a file declares with an `Expression<Func<` parameter (query helpers that take the
 * predicate from their caller). Read from the declaration statement: the identifier before its first `(`.
 */
export function expressionMethods(text) {
  const code = codeLines(text.split(/\r?\n/));
  const names = new Set();
  code.forEach((c, i) => {
    if (!/\bExpression<\s*Func</.test(c)) return;
    const declaration = code.slice(statementStart(code, i), i + 1).join(' ');
    const name = /(\w+)\s*(?:<[^<>()]*>)?\s*\(/.exec(declaration)?.[1];
    if (name) names.add(name);
  });
  return names;
}

/**
 * Scan one file's text. `options.calls` names the methods whose lambda arguments are expression trees
 * (`expressionMethods` of the other files): a call of one that passes a lambda is an `error` hit. Returns
 *   hits       every statement that matches a pattern: {line, head, kind, protected} (line is 1-based, the
 *              first line of the statement)
 *   fileWide   {line, reason} when a header `disable all` is never restored, else null
 *   problems   {line, message}: a `disable all` never restored, a `restore all` with nothing to restore
 */
export function scanSource(text, { calls = [] } = {}) {
  const lines = text.split(/\r?\n/);
  const code = codeLines(lines);
  const disabledAt = new Array(lines.length).fill(false);
  const problems = [];
  let open = null; // {line, header, reason}
  let seenCode = false;
  let fileWide = null;
  let headerOpen = false;

  lines.forEach((line, i) => {
    const isComment = code[i].trim() === '' && line.trim() !== '';
    const dis = isComment ? DISABLE.exec(line) : null;
    if (dis && !open) {
      const reason = dis[1].replace(/^\s*:\s*/, '').trim();
      open = { line: i + 1, header: !seenCode, reason };
      headerOpen ||= open.header;
    } else if (isComment && RESTORE.test(line)) {
      if (open) {
        if (open.header) headerOpen = false;
        open = null;
      } else {
        problems.push({ line: i + 1, message: '`// Stryker restore all` with no `// Stryker disable all` before it' });
      }
    }
    if (!isHeaderLine(code[i])) seenCode = true;
    disabledAt[i] = open !== null;
  });

  if (open) {
    if (open.header) fileWide = { line: open.line, reason: open.reason };
    else problems.push({ line: open.line, message: '`// Stryker disable all` is never closed by a `// Stryker restore all`' });
  }

  const patterns = [...PATTERNS];
  for (const name of calls) patterns.push({ kind: 'error', re: new RegExp(`\\b${name}\\s*\\(`), lambda: true });

  const byStart = new Map();
  code.forEach((c, i) => {
    for (const { kind, re, lambda } of patterns) {
      if (!re.test(c)) continue;
      const start = statementStart(code, i);
      // a call of a query helper only matters when it passes a lambda (the declaration has none)
      if (lambda) {
        const text = code.slice(start, statementEnd(code, i) + 1);
        if (!text.some((l) => l.includes('=>')) || text.some((l) => /\bExpression<\s*Func</.test(l))) continue; // no lambda, or the declaration itself
      }
      let covered = true;
      const end = lambda ? statementEnd(code, i) : i;
      for (let k = start; k <= end; k++) covered &&= disabledAt[k];
      const prev = byStart.get(start);
      if (prev) {
        if (kind === 'error') prev.kind = 'error';
        prev.protected &&= covered;
      } else {
        byStart.set(start, { line: start + 1, head: head(lines[start]), kind, protected: covered });
      }
    }
  });
  return { hits: [...byStart.values()].toSorted((a, b) => a.line - b.line), fileWide, problems };
}

function head(line) {
  const t = line.trim().replace(/\s+/g, ' ');
  return t.length > HEAD_MAX ? `${t.slice(0, HEAD_MAX - 1)}…` : t;
}

/**
 * Scan every mutable `.cs` file under the source root (`obj/`, `bin/` and `Internal/Generated` are
 * skipped by `listMutableFiles`). Paths in the result are relative to the source root.
 *   errors     unprotected `.Query<` and friends
 *   reviews    unprotected `Expression<Func<` outside the allow-list
 *   allowed    unprotected `Expression<Func<` in an allow-listed file, with the reason
 *   fileWide   files with a file-wide disable, with its reason
 *   problems   unbalanced disable/restore comments
 */
export function scanTree(sourceRoot, { allow = ALLOW_LIST } = {}) {
  const result = { files: 0, errors: [], reviews: [], allowed: [], fileWide: [], problems: [] };
  const paths = listMutableFiles(sourceRoot);
  const texts = new Map(paths.map((path) => [path, readFileSync(join(sourceRoot, path), 'utf8')]));
  const calls = new Set();
  for (const [path, text] of texts) if (!Object.hasOwn(allow, path)) for (const name of expressionMethods(text)) calls.add(name);
  for (const path of paths) {
    result.files++;
    const scan = scanSource(texts.get(path), { calls });
    if (scan.fileWide) result.fileWide.push({ path, ...scan.fileWide });
    for (const p of scan.problems) result.problems.push({ path, ...p });
    for (const hit of scan.hits) {
      if (hit.protected) continue;
      const entry = { path, line: hit.line, head: hit.head };
      if (hit.kind === 'error') result.errors.push(entry);
      else if (Object.hasOwn(allow, path)) result.allowed.push({ ...entry, reason: allow[path] });
      else result.reviews.push(entry);
    }
  }
  return result;
}

/** The scan fails on an unprotected query or an unbalanced comment; reviews and file-wide only inform. */
export const failed = (result) => result.errors.length > 0 || result.problems.length > 0;

/** Text report. `show(path)` maps a source-root-relative path to what is printed before `:line`. */
export function formatReport(result, show = (p) => p) {
  const row = (e) => `  ${show(e.path)}:${e.line}  ${e.head}`;
  const out = [];
  const section = (title, rows, fmt = row) => {
    if (rows.length) out.push(`${title} (${rows.length}):`, ...rows.map(fmt), '');
  };
  section('Unprotected Marten query statements: put `// Stryker disable all : <reason>` before and `// Stryker restore all` after', result.errors);
  section('Unbalanced Stryker comments', result.problems, (p) => `  ${show(p.path)}:${p.line}  ${p.message}`);
  section('Review: `Expression<Func<` outside a Marten query? Protect it or add the file to ALLOW_LIST', result.reviews);
  section('Allowed `Expression<Func<` (ALLOW_LIST)', result.allowed, (e) => `${row(e)}\n    ${e.reason}`);
  section('File-wide `Stryker disable all` (counts as protected, review that the whole file needs it)', result.fileWide, (f) => `  ${show(f.path)}:${f.line}  ${f.reason || '(no reason given)'}`);
  out.push(failed(result)
    ? `FAIL: ${result.errors.length} unprotected statement(s), ${result.problems.length} unbalanced comment(s) in ${result.files} files.`
    : `OK: no unprotected Marten query in ${result.files} files (${result.reviews.length} to review, ${result.fileWide.length} file-wide).`);
  return out.join('\n');
}
