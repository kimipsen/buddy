import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, test } from 'node:test';
import { ALLOW_LIST, expressionMethods, failed, formatReport, scanSource, scanTree } from './marten-queries.mjs';
import { makeTree } from './tree.testutil.mjs';

const trees = [];
after(() => trees.forEach((t) => t.cleanup()));
const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'check-marten-queries.mjs');

const PROTECTED = `using Marten;
namespace buddy.Features.X;

public class Store(IQuerySession session)
{
    public async Task<IReadOnlyList<Doc>> ListAsync(Guid id, CancellationToken ct)
    {
        // Stryker disable all : Marten translates this query
        return await session.Query<Doc>().Where(d => d.Id == id).ToListAsync(ct);
        // Stryker restore all
    }

    public async Task<int> CountAsync(Guid id, CancellationToken ct)
    {
        var rows = new List<int>();
        // Stryker disable all : Marten translates this query
        var n = await session.Query<Doc>()
            .Where(d => d.Id == id)
            .CountAsync(ct);
        // Stryker restore all
        return n + rows.Count;
    }

    public async Task DropAsync(Guid id, CancellationToken ct)
    {
        // Stryker disable all : Marten translates this delete
        session.DeleteWhere<Doc>(d => d.Id == id);
        // Stryker restore all
        await session.SaveChangesAsync(ct);
    }
}
`;

/** `PROTECTED` with the two comment lines around the statement that contains `needle` removed. */
function unprotect(source, needle) {
  const lines = source.split('\n');
  const at = lines.findIndex((l) => l.includes(needle));
  let from = at;
  while (!lines[from].includes('Stryker disable all')) from--;
  let to = at;
  while (!lines[to].includes('Stryker restore all')) to++;
  return lines.filter((_, i) => i !== from && i !== to).join('\n');
}

describe('scanSource', () => {
  test('a statement between disable and restore is protected, also when it spans lines', () => {
    const scan = scanSource(PROTECTED);
    assert.equal(scan.hits.length, 3);
    assert.ok(scan.hits.every((h) => h.protected));
    assert.deepEqual(scan.problems, []);
    assert.equal(scan.fileWide, null);
  });

  test('an unprotected statement is reported with its first line and head', () => {
    const scan = scanSource(unprotect(PROTECTED, 'var n = await session.Query'));
    const open = scan.hits.filter((h) => !h.protected);
    assert.equal(open.length, 1);
    assert.equal(open[0].kind, 'error');
    assert.equal(open[0].head, 'var n = await session.Query<Doc>()');
    assert.equal(open[0].line, 16); // the line of `var n`, not of `.Where` or `.CountAsync`
  });

  test('R2.6: removing the comments from one query reports exactly that statement', () => {
    const heads = (src) => scanSource(src).hits.filter((h) => !h.protected).map((h) => h.head);
    assert.deepEqual(heads(PROTECTED), []);
    assert.deepEqual(heads(unprotect(PROTECTED, 'session.DeleteWhere')), ['session.DeleteWhere<Doc>(d => d.Id == id);']);
    assert.deepEqual(heads(unprotect(PROTECTED, 'return await session.Query')), ['return await session.Query<Doc>().Where(d => d.Id == id).ToListAsync(ct);']);
  });

  test('every listed pattern is a hit', () => {
    const src = `class A {
    void M() {
        var a = session.Query<Doc>();
        var b = session.Events.QueryAllRawEvents();
        var c = session.Events.QueryRawEventDataOnly<E>();
        session.DeleteWhere<Doc>(d => true);
    }
}`;
    assert.deepEqual(scanSource(src).hits.map((h) => h.kind), ['error', 'error', 'error', 'error']);
  });

  test('a disable with no restore fails, and its statements stay protected', () => {
    const src = `class A {
    void M() {
        // Stryker disable all : x
        var a = session.Query<Doc>();
    }
}`;
    const scan = scanSource(src);
    assert.equal(scan.problems.length, 1);
    assert.equal(scan.problems[0].line, 3);
    assert.match(scan.problems[0].message, /never closed/);
    assert.equal(scan.hits[0].protected, true);
    assert.equal(scan.fileWide, null);
  });

  test('a statement after the restore is not protected', () => {
    const src = `class A {
    void M() {
        // Stryker disable all : x
        var a = session.Query<Doc>();
        // Stryker restore all
        var b = session.Query<Other>();
    }
}`;
    const hits = scanSource(src).hits;
    assert.deepEqual(hits.map((h) => h.protected), [true, false]);
    assert.equal(hits[1].line, 6);
  });

  test('a restore as the trivia of the closing brace ends the range for the next member', () => {
    const src = `class A {
    Task<X> One() {
        // Stryker disable all : x
        return session.Query<Doc>().ToListAsync();
        // Stryker restore all
    }
    Task<X> Two() {
        return session.Query<Doc>().ToListAsync();
    }
}`;
    assert.deepEqual(scanSource(src).hits.map((h) => h.protected), [true, false]);
  });

  test('a restore with nothing to restore is a problem', () => {
    const scan = scanSource('class A {\n    // Stryker restore all\n}\n');
    assert.equal(scan.problems.length, 1);
    assert.match(scan.problems[0].message, /restore all/);
  });

  test('a header disable that is never restored is file-wide: protected, listed with its reason', () => {
    const src = `// Stryker disable all : Marten translates every query in this file
using Marten;
namespace buddy.X;
class A {
    void M() { var a = session.Query<Doc>(); }
    void N() {
        var b = session.Events.QueryAllRawEvents();
    }
}`;
    const scan = scanSource(src);
    assert.deepEqual(scan.fileWide, { line: 1, reason: 'Marten translates every query in this file' });
    assert.deepEqual(scan.problems, []);
    assert.ok(scan.hits.every((h) => h.protected));
  });

  test('a disable after the first line of code is not file-wide', () => {
    const src = `using Marten;
class A {
// Stryker disable all : x
    void M() { var a = session.Query<Doc>(); }
}`;
    const scan = scanSource(src);
    assert.equal(scan.fileWide, null);
    assert.equal(scan.problems.length, 1);
  });

  test('a header disable that is restored later is an ordinary pair', () => {
    const src = `// Stryker disable all : header
class A {
    void M() { var a = session.Query<Doc>(); }
    // Stryker restore all
    void N() { var b = session.Query<Doc>(); }
}`;
    const scan = scanSource(src);
    assert.equal(scan.fileWide, null);
    assert.deepEqual(scan.hits.map((h) => h.protected), [true, false]);
  });

  test('patterns in comments and strings are not hits; `disable once all` is not a disable', () => {
    const src = `class A {
    // session.Query<Doc>() is what the handler used to call
    /// <summary>DeleteWhere is not used.</summary>
    /* QueryAllRawEvents
       spans lines */
    string s = "session.Query<Doc>()" + @"DeleteWhere ""x""";
    void M() {
        // Stryker disable once all : one statement
        var a = session.Query<Doc>();
    }
}`;
    const hits = scanSource(src).hits;
    assert.equal(hits.length, 1);
    assert.equal(hits[0].protected, false);
    assert.equal(hits[0].line, 9);
  });

  test('an Expression<Func< parameter is a review hit, on the line of the declaration', () => {
    const src = `class A {
    [Obsolete]
    public static IRuleBuilder<T, D> Between<T, D>(
        this IRuleBuilder<T, D> rule,
        Expression<Func<T, D>> other) { return rule; }
}`;
    const hits = scanSource(src).hits;
    assert.equal(hits.length, 1);
    assert.equal(hits[0].kind, 'review');
    assert.equal(hits[0].line, 3);
    assert.equal(hits[0].head, 'public static IRuleBuilder<T, D> Between<T, D>(');
  });

  test('a statement with a query and an Expression is an error', () => {
    const src = 'class A { void M(Expression<Func<D, bool>> p) { var a = session.Query<D>().Where(p); } }';
    assert.equal(scanSource(src).hits[0].kind, 'error');
  });

  test('a long head is cut', () => {
    const hits = scanSource(`class A { void M() {\n var a = session.Query<Doc>().${'Where(x => true).'.repeat(20)}ToList();\n} }`).hits;
    assert.equal(hits[0].head.length, 100);
    assert.ok(hits[0].head.endsWith('…'));
  });
});

describe('calls of a query helper that takes an expression tree (found by the instrumented-assembly check)', () => {
  const HELPER = `class Eraser {
    private async Task EraseInvitesAsync(
        UserId erasedBy,
        System.Linq.Expressions.Expression<Func<InviteDocument, bool>> belongsToSubject,
        CancellationToken ct)
    {
        // Stryker disable all : the query
        var docs = await session.Query<InviteDocument>().Where(belongsToSubject).ToListAsync(ct);
        // Stryker restore all
    }
}`;

  test('expressionMethods reads the method name of a multi-line declaration and of a generic one', () => {
    assert.deepEqual([...expressionMethods(HELPER)], ['EraseInvitesAsync']);
    assert.deepEqual([...expressionMethods('class A { static void ValidDateRange<T>(\n this IRuleBuilder<T> b,\n Expression<Func<T, DateOnly>> from) {} }')], ['ValidDateRange']);
    assert.deepEqual([...expressionMethods('class A { void M(Func<D, bool> p) {} }')], []);
    assert.deepEqual([...expressionMethods('// void M(Expression<Func<D, bool>> p)\nclass A {}')], []);
  });

  const call = (body) => `class A { async Task Erase() {\n${body}\n} }`;

  test('a call that passes a lambda is an error when it is not protected', () => {
    const hits = scanSource(call('  await EraseInvitesAsync(child.UserId, d => d.ChildId == child.UserId.Value, ct);'), { calls: ['EraseInvitesAsync'] }).hits;
    assert.equal(hits.length, 1);
    assert.equal(hits[0].kind, 'error');
    assert.equal(hits[0].protected, false);
    assert.equal(hits[0].line, 2);
  });

  test('a call with the lambda on a later line is one statement, from its first line', () => {
    const body = '  await EraseInvitesAsync(\n    guardian.UserId,\n    d => d.InvitedBy == guardian.UserId.Value,\n    ct);';
    const hits = scanSource(call(body), { calls: ['EraseInvitesAsync'] }).hits;
    assert.deepEqual(hits.map((h) => [h.line, h.protected]), [[2, false]]);
  });

  test('a pair around the whole call protects it; a pair that starts after its first line does not', () => {
    const whole = scanSource(call('  // Stryker disable all : the lambda\n  await EraseInvitesAsync(\n    id,\n    d => d.A == 1,\n    ct);\n  // Stryker restore all'), { calls: ['EraseInvitesAsync'] });
    assert.deepEqual(whole.hits.map((h) => h.protected), [true]);
    const late = scanSource(call('  await EraseInvitesAsync(\n    id,\n  // Stryker disable all : late\n    d => d.A == 1,\n    ct);\n  // Stryker restore all'), { calls: ['EraseInvitesAsync'] });
    assert.deepEqual(late.hits.map((h) => h.protected), [false]);
  });

  test('a call without a lambda, a call of another method and the declaration are not hits', () => {
    const calls = ['EraseInvitesAsync'];
    assert.deepEqual(scanSource(call('  await EraseInvitesAsync(id, predicate, ct);'), { calls }).hits, []);
    assert.deepEqual(scanSource(call('  await OtherAsync(id, d => d.A == 1, ct);'), { calls }).hits, []);
    assert.deepEqual(scanSource(call('  await EraseInvitesAsyncMore(id, d => d.A == 1, ct);'), { calls }).hits, []);
    assert.deepEqual(scanSource(call('  // await EraseInvitesAsync(id, d => d.A == 1, ct);\n  var s = "EraseInvitesAsync(d => 1)";'), { calls }).hits, []);
    assert.equal(scanSource(HELPER, { calls }).hits.filter((h) => h.kind === 'error' && !h.protected).length, 0);
  });

  test('without `calls` nothing changes', () => {
    assert.deepEqual(scanSource(call('  await EraseInvitesAsync(id, d => d.A == 1, ct);')).hits, []);
  });
});

describe('scanTree', () => {
  const unprotectedQuery = 'class A { void M() {\n  var a = session.Query<Doc>();\n} }\n';
  const expression = 'class A { void M(Expression<Func<D, bool>> p) {} }\n';

  test('skips Internal/Generated, obj and bin', () => {
    const t = makeTree({
      'Internal/Generated/H.cs': unprotectedQuery,
      'obj/x.cs': unprotectedQuery,
      'Features/A/bin/y.cs': unprotectedQuery,
      'Features/A/Ok.cs': 'class Ok {}\n',
    });
    trees.push(t);
    const r = scanTree(t.root);
    assert.equal(r.files, 1);
    assert.deepEqual(r.errors, []);
    assert.equal(failed(r), false);
  });

  test('reports errors with the path relative to the source root', () => {
    const t = makeTree({ 'Features/A/Store.cs': unprotectedQuery });
    trees.push(t);
    const r = scanTree(t.root);
    assert.deepEqual(r.errors, [{ path: 'Features/A/Store.cs', line: 2, head: 'var a = session.Query<Doc>();' }]);
    assert.equal(failed(r), true);
  });

  test('the allow-list names the two FluentValidation files; a review elsewhere does not fail', () => {
    assert.deepEqual(Object.keys(ALLOW_LIST).toSorted(), [
      'Common/Validation/DateRangeRules.cs',
      'Features/SleepDiaries/ShiftSleepEntryDates/ShiftSleepEntryDatesCommand.cs',
    ]);
    assert.ok(Object.values(ALLOW_LIST).every((reason) => reason.length > 10));

    const t = makeTree({
      'Common/Validation/DateRangeRules.cs': expression,
      'Features/SleepDiaries/ShiftSleepEntryDates/ShiftSleepEntryDatesCommand.cs': expression,
      'Features/B/Other.cs': expression,
    });
    trees.push(t);
    const r = scanTree(t.root);
    assert.deepEqual(r.allowed.map((a) => a.path), ['Common/Validation/DateRangeRules.cs', 'Features/SleepDiaries/ShiftSleepEntryDates/ShiftSleepEntryDatesCommand.cs']);
    assert.deepEqual(r.reviews.map((a) => a.path), ['Features/B/Other.cs']);
    assert.equal(failed(r), false);
  });

  test('a call of a helper declared in another file is found by name, and protecting it clears it', () => {
    const helper = 'class Eraser {\n  Task EraseInvitesAsync(Expression<Func<D, bool>> which, CancellationToken ct) => Task.CompletedTask;\n}\n';
    const bare = 'class Caller { async Task M() {\n  await eraser.EraseInvitesAsync(d => d.ChildId == id, ct);\n} }\n';
    const wrapped = 'class Caller { async Task M() {\n  // Stryker disable all : why\n  await eraser.EraseInvitesAsync(d => d.ChildId == id, ct);\n  // Stryker restore all\n} }\n';
    const t = makeTree({ 'Features/A/Eraser.cs': helper, 'Features/B/Caller.cs': bare });
    trees.push(t);
    const r = scanTree(t.root);
    assert.deepEqual(r.errors, [{ path: 'Features/B/Caller.cs', line: 2, head: 'await eraser.EraseInvitesAsync(d => d.ChildId == id, ct);' }]);
    assert.equal(failed(r), true);
    t.write('Features/B/Caller.cs', wrapped);
    assert.equal(failed(scanTree(t.root)), false);
  });

  test('a method of an allow-listed file is not a query helper: its callers are not hits', () => {
    const t = makeTree({
      'Common/Validation/DateRangeRules.cs': 'class R { static void ValidDateRange<T>(Expression<Func<T, DateOnly>> from) {} }\n',
      'Features/B/Validator.cs': 'class V { V() {\n  ValidDateRange<C>(c => c.From);\n} }\n',
    });
    trees.push(t);
    assert.deepEqual(scanTree(t.root).errors, []);
  });

  test('the allow-list does not excuse a `.Query<` in an allow-listed file', () => {
    const t = makeTree({ 'Common/Validation/DateRangeRules.cs': unprotectedQuery });
    trees.push(t);
    assert.equal(scanTree(t.root).errors.length, 1);
  });

  test('file-wide disables are listed separately and do not fail', () => {
    const t = makeTree({ 'Features/A/Store.cs': `// Stryker disable all : why\n${unprotectedQuery}` });
    trees.push(t);
    const r = scanTree(t.root);
    assert.deepEqual(r.fileWide, [{ path: 'Features/A/Store.cs', line: 1, reason: 'why' }]);
    assert.equal(failed(r), false);
    assert.match(formatReport(r), /File-wide[^\n]*\n  Features\/A\/Store\.cs:1  why/);
  });

  test('an unbalanced disable fails', () => {
    const t = makeTree({ 'Features/A/Store.cs': 'class A {\n// Stryker disable all : x\n}\n' });
    trees.push(t);
    const r = scanTree(t.root);
    assert.equal(r.problems.length, 1);
    assert.equal(failed(r), true);
  });
});

describe('report and CLI', () => {
  test('lists `file:line  head` and a verdict line', () => {
    const t = makeTree({ 'Features/A/Store.cs': 'class A { void M() {\n  var a = session.Query<Doc>();\n} }\n' });
    trees.push(t);
    const text = formatReport(scanTree(t.root), (p) => `src/${p}`);
    assert.match(text, /^ {2}src\/Features\/A\/Store\.cs:2 {2}var a = session\.Query<Doc>\(\);$/m);
    assert.match(text, /FAIL: 1 unprotected statement\(s\), 0 unbalanced comment\(s\) in 1 files\.$/);
  });

  test('exit 1 with an unprotected query, exit 0 once protected', () => {
    const t = makeTree({ 'Features/A/Store.cs': 'class A { void M() {\n  var a = session.Query<Doc>();\n} }\n' });
    trees.push(t);
    const bad = spawnSync('node', [cli, '--root', t.root], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /Store\.cs:2 {2}var a = session\.Query<Doc>\(\);/);

    t.write('Features/A/Store.cs', 'class A { void M() {\n  // Stryker disable all : x\n  var a = session.Query<Doc>();\n  // Stryker restore all\n} }\n');
    const good = spawnSync('node', [cli, '--root', t.root], { encoding: 'utf8' });
    assert.equal(good.status, 0, good.stdout);
    assert.match(good.stdout, /^OK: /m);
  });

  test('a bad argument exits 2', () => {
    assert.equal(spawnSync('node', [cli, '--nope'], { encoding: 'utf8' }).status, 2);
  });
});
