// Stub of the SonarCloud web API for sonarcloud-release-label.test.sh. No dependencies.
//
//   node sonarcloud-release-label.fake-api.mjs <scenario.json> <port-file> <log-file>
//
// Listens on 127.0.0.1 (random port), writes the port to <port-file>, appends one JSON line per
// request to <log-file> and runs until it is killed. Lines starting with `#` in the scenario file
// are comments (fixtures say there whether they are copied from documentation or hand-written).
//
// Scenario fields (all optional except token):
//   token         the fake token; the log says whether Authorization equals "Bearer <token>" and
//                 whether the token appears anywhere in the URL or body
//   project,branch  what `search` must be asked for; anything else answers an empty list
//   validate      {status, body, failTimes}            for GET /api/authentication/validate; the first
//                 failTimes requests answer 503
//   analyses      newest first; {key, revision?, date, events: [{key, category, name}]}. An analysis
//                 or an event with `fromRound: N` is visible from the Nth fetch round on. A fetch
//                 round is a request for page 1, so paging does not shift N.
//   search        {pageSize, overstateTotal, ignorePage, failRounds: [n], failStatus, alwaysStatus}
//   createEvent   {status, body, echoAuth}             echoAuth puts the Authorization header in the body.
//                 Without a status of its own it answers 400 for an analysis that has a VERSION event.
//   updateEvent   {status, body}                       answers 404 for an event that does not exist
//
// Log line: {method, path, query, form, round, auth, leak}.
import { createServer } from 'node:http';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const [scenarioFile, portFile, logFile] = process.argv.slice(2);
if (!scenarioFile || !portFile || !logFile) {
  console.error('usage: fake-api.mjs <scenario.json> <port-file> <log-file>');
  process.exit(2);
}

const text = readFileSync(scenarioFile, 'utf8')
  .split('\n')
  .filter((line) => !line.startsWith('#'))
  .join('\n');
const scenario = JSON.parse(text);
const token = scenario.token ?? '';
const search = scenario.search ?? {};
let round = 0;
let validations = 0;

const visible = (o) => !o.fromRound || o.fromRound <= round;
const strip = ({ fromRound, ...rest }) => rest;

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function searchBody(query) {
  const p = Math.max(1, Number(query.p ?? 1));
  const ps = search.pageSize ?? Math.min(500, Number(query.ps ?? 100));
  const matches = query.project === (scenario.project ?? 'kimipsen_buddy') &&
    query.branch === (scenario.branch ?? 'master');
  const all = matches
    ? (scenario.analyses ?? []).filter(visible).map((a) => ({
        ...strip(a),
        events: (a.events ?? []).filter(visible).map(strip),
      }))
    : [];
  const index = search.ignorePage ? 1 : p;
  const slice = all.slice((index - 1) * ps, index * ps);
  return {
    paging: { pageIndex: index, pageSize: ps, total: all.length + (search.overstateTotal ?? 0) },
    analyses: slice,
  };
}

const server = createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    const url = new URL(req.url, 'http://127.0.0.1');
    const query = Object.fromEntries(url.searchParams);
    const form = Object.fromEntries(new URLSearchParams(raw));
    const isSearch = url.pathname === '/api/project_analyses/search';
    if (isSearch && (query.p === undefined || query.p === '1')) round += 1;
    const authHeader = req.headers.authorization ?? '';
    appendFileSync(
      logFile,
      JSON.stringify({
        method: req.method,
        path: url.pathname,
        query,
        form,
        round: isSearch ? round : undefined,
        auth: token !== '' && authHeader === `Bearer ${token}`,
        leak: token !== '' && (req.url + raw).includes(token),
      }) + '\n',
    );

    if (url.pathname === '/api/authentication/validate' && req.method === 'GET') {
      const v = scenario.validate ?? { status: 200, body: { valid: true } };
      validations += 1;
      if (validations <= (v.failTimes ?? 0)) {
        return send(res, 503, { errors: [{ msg: 'maintenance' }] });
      }
      return send(res, v.status ?? 200, v.body ?? { valid: true });
    }
    if (isSearch && req.method === 'GET') {
      if (search.alwaysStatus) {
        return send(res, search.alwaysStatus, { errors: [{ msg: 'search refused' }] });
      }
      if ((search.failRounds ?? []).includes(round)) {
        return send(res, search.failStatus ?? 500, { errors: [{ msg: 'search failed' }] });
      }
      return send(res, 200, searchBody(query));
    }
    if (url.pathname === '/api/project_analyses/create_event' && req.method === 'POST') {
      const c = scenario.createEvent ?? {};
      const target = (scenario.analyses ?? []).find((a) => a.key === form.analysis);
      const taken = (target?.events ?? []).filter(visible).some((e) => e.category === 'VERSION');
      if (c.status === undefined && taken) {
        return send(res, 400, { errors: [{ msg: 'A version event already exists on this analysis' }] });
      }
      const body = { ...(c.body ?? {}) };
      if (c.echoAuth) {
        body.errors = [...(body.errors ?? []), { msg: `bad credentials ${authHeader}` }];
        body.debug = authHeader;
      }
      return send(res, c.status ?? 200, body);
    }
    if (url.pathname === '/api/project_analyses/update_event' && req.method === 'POST') {
      const u = scenario.updateEvent ?? {};
      const known = (scenario.analyses ?? []).flatMap((a) => a.events ?? []).filter(visible);
      if (u.status === undefined && !known.some((e) => e.key === form.event)) {
        return send(res, 404, { errors: [{ msg: 'Event not found' }] });
      }
      return send(res, u.status ?? 200, u.body ?? { event: { key: form.event, name: form.name } });
    }
    return send(res, 404, { errors: [{ msg: 'not found' }] });
  });
});

server.listen(0, '127.0.0.1', () => {
  writeFileSync(portFile, String(server.address().port));
});
