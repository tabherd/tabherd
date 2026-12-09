'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const trackers = require('../lib/trackers');

const JIRA = { type: 'jira', name: 'Work Jira', url: 'https://example.atlassian.net', email: 'me@example.com', token: 'jira-token', prefixes: ['abc', 'OPS'] };

test('a tracker is saved cleaned, and its token is kept unless replaced', () => {
  let r = trackers.save([], JIRA);
  assert.equal(r.ok, true);
  const saved = r.tracker;
  assert.match(saved.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(saved.prefixes, ['ABC', 'OPS']);
  r = trackers.save(r.list, { ...saved, name: 'Renamed', token: undefined });
  assert.equal(r.list[0].token, 'jira-token', 'left out, the token is kept');
  assert.equal(r.list[0].name, 'Renamed');
  r = trackers.save(r.list, { ...saved, token: '' });
  assert.equal(r.list[0].token, '', 'empty clears it');
  assert.deepEqual(trackers.forPage(r.list)[0].tokenSet, false);
  assert.ok(!('token' in trackers.forPage(r.list)[0]), 'the page never gets a token');
  assert.deepEqual(trackers.remove(r.list, saved.id), []);
});

test('what a tracker needs is checked', () => {
  assert.match(trackers.save([], { ...JIRA, url: 'http://example.atlassian.net' }).error, /address/, 'https, except on this computer');
  assert.equal(trackers.save([], { ...JIRA, url: 'http://127.0.0.1:9000' }).ok, true);
  assert.match(trackers.save([], { ...JIRA, url: 'https://user:pw@example.atlassian.net' }).error, /address/);
  assert.match(trackers.save([], { ...JIRA, prefixes: ['1AB'] }).error, /prefixes/);
  assert.match(trackers.save([], { ...JIRA, name: ' ' }).error, /name/);
  assert.match(trackers.save([], { ...JIRA, type: 'trello' }).error, /Jira, Linear/);
  const gh = trackers.save([], { type: 'github', name: 'GitHub', token: 'ignored', prefixes: ['X'], url: 'https://x' }).tracker;
  assert.deepEqual([gh.token, gh.url, gh.prefixes], ['', '', []], "GitHub uses gh's sign-in, and repositories name themselves");
});

// A stand-in for Jira, Atlassian's gateway, Linear and Zendesk at once,
// answering as their documentation says.
function standIn() {
  const asked = [];
  const server = http.createServer((req, res) => {
    asked.push({ url: req.url, auth: req.headers.authorization });
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const basicJira = `Basic ${Buffer.from('me@example.com:jira-token').toString('base64')}`;
    // Jira: a classic token works at the site; a scoped one only through the gateway.
    if (req.url === '/site/rest/api/3/myself') return req.headers.authorization === basicJira ? reply(200, { displayName: 'Ada' }) : reply(401, {});
    if (req.url === '/scoped/rest/api/3/myself') return reply(401, {});
    if (req.url === '/scoped/_edge/tenant_info') return reply(200, { cloudId: '22222222-2222-4222-8222-222222222222' });
    if (req.url === '/gw/ex/jira/22222222-2222-4222-8222-222222222222/rest/api/3/myself') return reply(200, { displayName: 'Scoped Ada' });
    if (req.url === '/linear') return req.headers.authorization === 'lin_api_ok' ? reply(200, { data: { viewer: { name: 'Lin' } } }) : reply(400, { errors: [{}] });
    // Zendesk answers a refused sign-in with an anonymous user.
    if (req.url === '/zd/api/v2/users/me.json') {
      const ok = req.headers.authorization === `Basic ${Buffer.from('me@example.com/token:zd-token').toString('base64')}` || req.headers.authorization === 'Bearer zd-oauth';
      return reply(200, { user: ok ? { id: 7, name: 'Zed' } : { id: null, name: 'Anonymous user' } });
    }
    reply(404, {});
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asked, base: `http://127.0.0.1:${server.address().port}` })));
}

test('Test signs in to each system and says as whom', async () => {
  const s = await standIn();
  trackers.endpoints.linear = `${s.base}/linear`;
  trackers.endpoints.atlassian = `${s.base}/gw`;
  try {
    const t = (fields) => trackers.save([], fields).tracker;
    assert.deepEqual(await trackers.test(t({ ...JIRA, url: `${s.base}/site` })), { ok: true, as: 'Ada' });
    assert.deepEqual(await trackers.test(t({ ...JIRA, url: `${s.base}/site`, token: 'wrong' })), { ok: false, error: 'Jira refused the sign-in. Check the email and API token.' });
    assert.deepEqual(await trackers.test(t({ ...JIRA, url: `${s.base}/scoped` })), { ok: true, as: 'Scoped Ada' }, 'a scoped token goes through the gateway');
    assert.deepEqual(await trackers.test(t({ type: 'linear', name: 'L', token: 'lin_api_ok' })), { ok: true, as: 'Lin' });
    assert.equal(s.asked.find((a) => a.url === '/linear').auth, 'lin_api_ok', "Linear's key goes as it is, no Bearer");
    assert.equal((await trackers.test(t({ type: 'linear', name: 'L', token: 'bad' }))).ok, false);
    const zd = { type: 'zendesk', name: 'Z', url: `${s.base}/zd`, email: 'me@example.com', token: 'zd-token' };
    assert.deepEqual(await trackers.test(t(zd)), { ok: true, as: 'Zed' });
    assert.deepEqual(await trackers.test(t({ ...zd, auth: 'oauth', token: 'zd-oauth' })), { ok: true, as: 'Zed' });
    assert.equal((await trackers.test(t({ ...zd, token: 'bad' }))).ok, false, 'an anonymous answer is a refusal');
    assert.equal((await trackers.test(t({ ...JIRA, token: '' }))).error, 'Set its token first.');
    const errors = JSON.stringify(await Promise.all([trackers.test(t({ ...JIRA, url: `${s.base}/site`, token: 'secret-wrong' }))]));
    assert.ok(!errors.includes('secret-wrong'), 'no token in an error');
  } finally {
    s.server.close();
  }
});

test("GitHub's Test asks gh, and says what to do if it can't", async () => {
  const gh = trackers.save([], { type: 'github', name: 'GitHub' }).tracker;
  trackers.useGh(async () => ({ ok: true, stdout: 'octocat\n' }));
  assert.deepEqual(await trackers.test(gh), { ok: true, as: 'octocat' });
  trackers.useGh(async () => ({ ok: false, stdout: '' }));
  assert.match((await trackers.test(gh)).error, /gh auth login/);
  trackers.useGh(async () => ({ ok: false, missing: true, stdout: '' }));
  assert.match((await trackers.test(gh)).error, /cli\.github\.com/);
});

test("a tracker's Import is off at first, and its folder must be one on this computer", () => {
  const plain = trackers.save([], JIRA).tracker;
  assert.deepEqual([plain.import, plain.importFolder], [false, '']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-import-'));
  const on = trackers.save([], { ...JIRA, import: true, importFolder: dir }).tracker;
  assert.deepEqual([on.import, on.importFolder], [true, path.resolve(dir)]);
  assert.equal(trackers.save([], { ...JIRA, importFolder: '~' }).tracker.importFolder, os.homedir(), '~ is the home folder');
  for (const folder of [path.join(dir, 'missing'), 'relative/path']) {
    assert.match(trackers.save([], { ...JIRA, importFolder: folder }).error, /isn't a folder/);
  }
  // Once saved, a folder that's gone doesn't lose the tracker.
  fs.rmSync(dir, { recursive: true });
  assert.equal(trackers.cleanList([on])[0].importFolder, path.resolve(dir));
});

test('a tracker can import only from a priority up, and imports any priority at first', () => {
  assert.equal(trackers.save([], JIRA).tracker.minPriority, '', 'any priority, or none');
  assert.equal(trackers.save([], { ...JIRA, minPriority: 'high' }).tracker.minPriority, 'high');
  assert.equal(trackers.save([], { type: 'github', name: 'GitHub', minPriority: 'urgent' }).tracker.minPriority, 'urgent', 'GitHub too, by its labels');
  assert.equal(trackers.save([], { ...JIRA, minPriority: 'medium' }).ok, false, "only the dashboard's four");
});

test("a tracker's names for its priorities go into the dashboard's four", () => {
  const names = {
    urgent: ['Highest', 'Blocker', 'Critical', 'Urgent', 'P0'],
    high: ['High', 'Major', 'P1', 'P1 - High'],
    normal: ['Medium', 'Normal', 'P2'],
    low: ['Low', 'Lowest', 'Minor', 'Trivial', 'P3', 'priority: low', 'Priority/Low'],
  };
  for (const [priority, list] of Object.entries(names)) for (const name of list) assert.equal(trackers.priorityOf(name), priority, name);
  for (const name of ['', null, 'Someday', 'P5 - Someday']) assert.equal(trackers.priorityOf(name), null, String(name));
});

// Each system's search for what's assigned to you, answering as its
// documentation says, and keeping what was asked.
function searchStandIn() {
  const asked = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      asked.push({ method: req.method, url: req.url, body: body ? JSON.parse(body) : null });
      const reply = (status, data) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };
      const issue = (key, name, category, priority) => ({ key, fields: { summary: `Fix ${key}`, status: { name, statusCategory: { key: category } }, ...(priority ? { priority: { name: priority } } : {}), assignee: { displayName: 'Ada' } } });
      if (req.url === '/cloud/rest/api/3/search/jql') return reply(200, { issues: [issue('ABC-2', 'In Progress', 'indeterminate', 'Major'), issue('ABC-1', 'To Do', 'new', 'Someday'), { key: 'not a key' }], isLast: true });
      if (req.url === '/dc/rest/api/2/search') return reply(200, { issues: [issue('OPS-7', 'Open', 'new')], total: 1 });
      if (req.url === '/badproject/rest/api/3/search/jql') return reply(400, { errorMessages: ["The value 'NOPE' does not exist for the field 'project'."] });
      if (req.url === '/cloud/rest/api/3/status') {
        const status = (name, key) => ({ id: name, name, statusCategory: { key } });
        return reply(200, [status('In Progress', 'indeterminate'), status('To Do', 'new'), status('Done', 'done'), status('To Do', 'new'), status("Won't Do", 'done')]);
      }
      if (req.url === '/linear' && /workflowStates\(/.test(asked.at(-1).body?.query || '')) {
        if (req.headers.authorization !== 'lin_api_ok') return reply(400, { errors: [{ message: 'Authentication required, not authenticated' }] });
        // Every team's states, filtered by team as Linear does, in two pages,
        // as a workspace with many teams has.
        const state = (team, name, type, position) => ({ team, name, type, position });
        const all = [
          ...[['In Progress', 'started', 2], ['Done', 'completed', 3], ['Todo', 'unstarted', 1], ['Triage', 'triage', 0], ['Canceled', 'canceled', 4]].map((s) => state('ENG', ...s)),
          ...[['Backlog', 'backlog', 0], ['Todo', 'unstarted', 1], ['In Review', 'started', 3]].map((s) => state('OPS', ...s)),
          state('WEB', 'Ready', 'unstarted', 2),
        ];
        const { after, filter } = asked.at(-1).body.variables;
        const teams = filter?.team?.key?.in;
        const nodes = all.filter((s) => !teams || teams.includes(s.team)).map(({ team, ...s }) => s);
        const page = after === 'page-2' ? nodes.slice(5) : nodes.slice(0, 5);
        return reply(200, { data: { workflowStates: { nodes: page, pageInfo: { hasNextPage: !after, endCursor: after ? null : 'page-2' } } } });
      }
      if (req.url === '/linear') {
        if (req.headers.authorization !== 'lin_api_ok') return reply(400, { errors: [{ message: 'Authentication required, not authenticated' }] });
        const node = { identifier: 'ENG-42', title: 'Tidy the CSS', url: 'https://linear.app/acme/issue/ENG-42/tidy', state: { name: 'Backlog', type: 'backlog', position: 1.5 }, priority: 2, priorityLabel: 'High', assignee: { name: 'Lin' } };
        const none = { identifier: 'ENG-43', title: 'Someday', url: 'https://linear.app/acme/issue/ENG-43/someday', state: { name: 'Backlog', type: 'backlog', position: 1.5 }, priority: 0, priorityLabel: 'No priority', assignee: { name: 'Lin' } };
        return reply(200, { data: { viewer: { assignedIssues: { nodes: [node, none] } } } });
      }
      if (req.url.startsWith('/zd/api/v2/search.json?')) {
        return reply(200, { results: [{ id: 4567, result_type: 'ticket', subject: 'Refund', status: 'open', priority: 'normal' }, { id: 4568, result_type: 'ticket', subject: 'Invoice', status: 'new', priority: null }, { id: 9, result_type: 'user', name: 'Not a ticket' }] });
      }
      reply(404, {});
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, asked, base: `http://127.0.0.1:${server.address().port}` })));
}

test("each tracker is asked for what's assigned to you and not done", async () => {
  const s = await searchStandIn();
  trackers.endpoints.linear = `${s.base}/linear`;
  const t = (fields) => trackers.save([], fields).tracker;
  try {
    const cloud = await trackers.assigned(t({ ...JIRA, url: `${s.base}/cloud` }));
    assert.deepEqual(
      cloud.tickets.map((x) => [x.key, x.category]),
      [
        ['ABC-2', 'progress'],
        ['ABC-1', 'todo'],
      ],
      'newest updated first, as Jira gave them',
    );
    assert.deepEqual(
      cloud.tickets.map((x) => [x.priority, x.priorityName]),
      [
        ['high', 'Major'],
        [undefined, 'Someday'],
      ],
      "Jira's names for its priorities, and one that isn't one of the four",
    );
    const cloudAsked = s.asked.find((a) => a.url.endsWith('/search/jql'));
    assert.equal(cloudAsked.method, 'POST');
    assert.equal(cloudAsked.body.jql, 'assignee = currentUser() AND statusCategory != Done AND project in ("ABC", "OPS") ORDER BY updated DESC');
    assert.deepEqual([cloudAsked.body.fields, cloudAsked.body.maxResults], [['summary', 'status', 'priority', 'assignee'], 100]);
    const dc = await trackers.assigned(t({ ...JIRA, url: `${s.base}/dc`, email: '', prefixes: [] }));
    assert.deepEqual(
      dc.tickets.map((x) => x.key),
      ['OPS-7'],
      'Data Center searches at version 2',
    );
    assert.equal(s.asked.find((a) => a.url === '/dc/rest/api/2/search').body.jql, 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC', 'no prefixes, every project');
    assert.equal((await trackers.assigned(t({ ...JIRA, url: `${s.base}/badproject` }))).error, "Jira answered 400: The value 'NOPE' does not exist for the field 'project'.");

    const linear = await trackers.assigned(t({ type: 'linear', name: 'L', token: 'lin_api_ok', prefixes: ['ENG'] }));
    assert.deepEqual(linear.tickets[0], { key: 'ENG-42', title: 'Tidy the CSS', status: 'Backlog', category: 'todo', stage: 1, position: 1.5, priority: 'high', priorityName: 'High', assignee: 'Lin', url: 'https://linear.app/acme/issue/ENG-42/tidy' });
    assert.deepEqual([linear.tickets[1].priority, linear.tickets[1].priorityName], [undefined, undefined], 'No priority is none');
    const linearAsked = s.asked.find((a) => a.url === '/linear').body;
    assert.match(linearAsked.query, / priority priorityLabel /);
    assert.match(linearAsked.query, /state \{ name type position \}/, "the state's place in its team's workflow is asked for");
    assert.match(linearAsked.query, /viewer \{ assignedIssues\(first: \$first, orderBy: updatedAt, filter: \$filter\)/);
    assert.deepEqual(linearAsked.variables, { first: 100, filter: { state: { type: { nin: ['completed', 'canceled', 'duplicate'] } }, team: { key: { in: ['ENG'] } } } });
    assert.deepEqual(await trackers.assigned(t({ type: 'linear', name: 'L', token: 'bad' })), { ok: false, auth: true, error: 'It refused the sign-in. Check its token.' });

    const zd = await trackers.assigned(t({ type: 'zendesk', name: 'Z', url: `${s.base}/zd`, email: 'me@example.com', token: 'z' }));
    assert.deepEqual(
      zd.tickets.map((x) => [x.key, x.status, x.priority, x.priorityName]),
      [
        ['#4567', 'Open', 'normal', 'Normal'],
        ['#4568', 'New', undefined, undefined],
      ],
      'only tickets, not other results',
    );
    const zdUrl = new URL(s.asked.find((a) => a.url.startsWith('/zd/')).url, s.base);
    assert.equal(zdUrl.searchParams.get('query'), 'type:ticket assignee:me status<solved');
    assert.deepEqual([zdUrl.searchParams.get('sort_by'), zdUrl.searchParams.get('sort_order')], ['updated_at', 'desc']);

    assert.deepEqual(await trackers.assigned(t({ ...JIRA, token: '' })), { ok: false, auth: true, error: 'Set its token first.' });
  } finally {
    s.server.close();
  }
});

test("GitHub's assigned issues come from gh, without pull requests, their keys in lower case", async () => {
  const gh = trackers.save([], { type: 'github', name: 'GitHub' }).tracker;
  let args = null;
  trackers.useGh(async (a) => {
    args = a;
    return {
      ok: true,
      stdout: JSON.stringify([
        { number: 5, title: 'Crash on start', state: 'open', state_reason: null, repo: 'Octo/App', assignee: { login: 'octocat' }, labels: ['bug', 'low-hanging fruit', 'priority: low', 'P1 - High'] },
        { number: 7, title: 'Tidy up', state: 'open', state_reason: null, repo: 'octo/app', assignee: { login: 'octocat' }, labels: ['low-hanging fruit', 'major-version'] },
        { number: 6, title: 'A pull request', state: 'open', repo: 'octo/app', pull_request: {} },
      ]),
    };
  });
  const r = await trackers.assigned(gh);
  assert.deepEqual(
    r.tickets[0],
    { key: 'octo/app#5', title: 'Crash on start', status: 'Open', category: 'progress', priority: 'high', priorityName: 'P1 - High', assignee: 'octocat', url: 'https://github.com/octo/app/issues/5', pullRequest: false },
    'its most pressing priority label',
  );
  assert.deepEqual(
    r.tickets.map((x) => x.key),
    ['octo/app#5', 'octo/app#7'],
  );
  assert.equal(r.tickets[1].priority, undefined, "labels that don't say they're a priority aren't taken for one");
  assert.ok(args[args.indexOf('--jq') + 1].includes('labels: [.labels[].name]'), 'its labels, by name');
  assert.deepEqual(args.slice(0, 10), ['api', '-X', 'GET', 'issues', '-f', 'filter=assigned', '-f', 'state=open', '-f', 'sort=updated']);
  assert.ok(args[args.indexOf('--jq') + 1].includes('select(.pull_request == null)'), 'pull requests are left out before they leave gh');
  trackers.useGh(async () => ({ ok: false, stdout: '', stderr: 'HTTP 401: Bad credentials' }));
  assert.deepEqual(await trackers.assigned(gh), { ok: false, auth: true, error: "gh isn't signed in. Run gh auth login." });
});

test('a tracker keeps the statuses Settings unticked, so a new status is imported until it is', () => {
  const plain = trackers.save([], JIRA).tracker;
  assert.deepEqual(plain.skipStatuses, [], 'every status, at first');
  const some = trackers.save([], { ...JIRA, skipStatuses: [' Triage ', 'In Review', 'Triage'] }).tracker;
  assert.deepEqual(some.skipStatuses, ['Triage', 'In Review'], 'trimmed, each once');
  const gh = trackers.save([], { type: 'github', name: 'GitHub', skipStatuses: ['Open'] }).tracker;
  assert.deepEqual(gh.skipStatuses, [], 'GitHub imports open issues, so it has none to leave out');
  for (const bad of [[''], [7], ['x'.repeat(101)], ['a\nb'], Array.from({ length: 201 }, (_, i) => `S${i}`), 'Triage']) {
    assert.match(trackers.save([], { ...JIRA, skipStatuses: bad }).error, /Leave out at most 200 statuses/);
  }
  assert.deepEqual(trackers.cleanList([{ ...some, skipStatuses: undefined }])[0].skipStatuses, [], 'one saved before there were any is left as it was');
});

test("a tracker's tickets are blocked in the statuses Settings ticks, Zendesk's Pending and On-hold at first", () => {
  assert.deepEqual(trackers.save([], JIRA).tracker.blockedStatuses, [], 'none at first');
  assert.deepEqual(trackers.save([], { ...JIRA, blockedStatuses: [' Blocked ', 'On Hold', 'Blocked'] }).tracker.blockedStatuses, ['Blocked', 'On Hold'], 'trimmed, each once');
  const zd = { type: 'zendesk', name: 'Z', url: 'https://example.zendesk.com', email: 'me@example.com', token: 'z' };
  assert.deepEqual(trackers.save([], zd).tracker.blockedStatuses, ['Pending', 'Hold'], 'waiting on the requester, or a third party');
  assert.deepEqual(trackers.save([], { ...zd, blockedStatuses: [] }).tracker.blockedStatuses, [], 'unticked, they stay unticked');
  assert.deepEqual(trackers.save([], { type: 'github', name: 'GitHub', blockedStatuses: ['Open'] }).tracker.blockedStatuses, [], 'GitHub is blocked only by other issues');
  for (const bad of [[''], ['x'.repeat(101)], 'Blocked']) assert.match(trackers.save([], { ...JIRA, blockedStatuses: bad }).error, /Tick at most 200 statuses as blocked/);
});

test("an import leaves out the tickets in a status that's unticked", async () => {
  const s = await searchStandIn();
  trackers.endpoints.linear = `${s.base}/linear`;
  const t = (fields) => trackers.save([], fields).tracker;
  try {
    await trackers.assigned(t({ ...JIRA, url: `${s.base}/cloud`, skipStatuses: ['In Review', 'Say "hi" \\ bye'] }));
    assert.equal(
      s.asked.find((a) => a.url.endsWith('/search/jql')).body.jql,
      'assignee = currentUser() AND statusCategory != Done AND project in ("ABC", "OPS") AND status not in ("In Review", "Say \\"hi\\" \\\\ bye") ORDER BY updated DESC',
      'each name quoted, with its quotes and backslashes escaped',
    );

    await trackers.assigned(t({ type: 'linear', name: 'L', token: 'lin_api_ok', prefixes: ['ENG'], skipStatuses: ['Triage'] }));
    assert.deepEqual(s.asked.find((a) => a.url === '/linear').body.variables.filter, {
      state: { type: { nin: ['completed', 'canceled', 'duplicate'] }, name: { nin: ['Triage'] } },
      team: { key: { in: ['ENG'] } },
    });

    await trackers.assigned(t({ type: 'zendesk', name: 'Z', url: `${s.base}/zd`, email: 'me@example.com', token: 'z', skipStatuses: ['Hold', 'Pending', 'status:solved'] }));
    const zdUrl = new URL(s.asked.find((a) => a.url.startsWith('/zd/')).url, s.base);
    assert.equal(zdUrl.searchParams.get('query'), 'type:ticket assignee:me status<solved -status:pending -status:hold', "only Zendesk's own statuses reach the query");
  } finally {
    s.server.close();
  }
});

test('each tracker lists the statuses an import could bring tickets in from', async () => {
  const s = await searchStandIn();
  trackers.endpoints.linear = `${s.base}/linear`;
  const t = (fields) => trackers.save([], fields).tracker;
  try {
    assert.deepEqual(await trackers.statuses(t({ ...JIRA, url: `${s.base}/cloud` })), {
      ok: true,
      statuses: [
        { name: 'To Do', category: 'todo' },
        { name: 'In Progress', category: 'progress' },
      ],
    }, "the site's, not done, each once, to do first");

    const linear = await trackers.statuses(t({ type: 'linear', name: 'L', token: 'lin_api_ok', prefixes: ['ENG', 'OPS'] }));
    assert.deepEqual(
      linear.statuses.map((x) => [x.name, x.category]),
      [
        ['Triage', 'todo'],
        ['Backlog', 'todo'],
        ['Todo', 'todo'],
        ['In Progress', 'progress'],
        ['In Review', 'progress'],
      ],
      "its teams' states in Linear's order, not finished, each name once",
    );
    const linearAsked = () => s.asked.filter((a) => a.url === '/linear').map((a) => a.body.variables);
    const prefixed = { team: { key: { in: ['ENG', 'OPS'] } } };
    assert.deepEqual(linearAsked().slice(-2), [{ after: null, filter: prefixed }, { after: 'page-2', filter: prefixed }], "only its prefixes' teams, a page at a time");
    const every = await trackers.statuses(t({ type: 'linear', name: 'L', token: 'lin_api_ok' }));
    assert.equal(linearAsked().at(-1).filter, null, 'without prefixes, every team');
    assert.ok(every.statuses.some((x) => x.name === 'Ready'), "another team's states too");
    assert.deepEqual(await trackers.statuses(t({ type: 'linear', name: 'L', token: 'bad' })), { ok: false, auth: true, error: 'It refused the sign-in. Check its token.' });

    assert.deepEqual(
      (await trackers.statuses(t({ type: 'zendesk', name: 'Z', url: `${s.base}/zd`, email: 'me@example.com', token: 'z' }))).statuses.map((x) => x.name),
      ['New', 'Open', 'Pending', 'Hold'],
      'Zendesk has its own four before solved',
    );
    assert.deepEqual(await trackers.statuses(t({ type: 'github', name: 'GitHub' })), { ok: true, statuses: [] });
    assert.deepEqual(await trackers.statuses(t({ ...JIRA, token: '' })), { ok: false, auth: true, error: 'Set its token first.' });
  } finally {
    s.server.close();
  }
});
