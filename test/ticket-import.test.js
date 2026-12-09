'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// imported.json and todos.json go in a folder of their own.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-import-'));
process.env.TABHERD_DATA_DIR = path.join(home, 'data');
const trackers = require('../lib/trackers');
const tickets = require('../lib/tickets');
const todos = require('../lib/todos');
const ticketImport = require('../lib/ticket-import');
const store = require('../lib/store');

const folder = path.join(home, 'work');
fs.mkdirSync(folder);
const GH = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', type: 'github', name: 'GitHub', url: '', prefixes: [], import: true, importFolder: folder };
const OFF = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', type: 'github', name: 'Other', url: '', prefixes: [], import: false, importFolder: '' };

// gh, with the issues assigned to you in octo/app, newest updated first, and
// each one's body. Counts what it's asked.
let assigned = [];
// Each issue's labels, by number, which give its priority.
const labels = {};
let listing = { ok: true };
const asked = { list: 0, read: [] };
trackers.useGh(async (args) => {
  if (args[1] === '-X' && args[3] === 'issues') {
    asked.list++;
    if (!listing.ok) return listing;
    return { ok: true, stdout: JSON.stringify(assigned.map((n) => ({ number: n, title: `Issue ${n}`, state: 'open', repo: 'octo/app', assignee: { login: 'me' }, labels: labels[n] || [] }))) };
  }
  const m = args[1].match(/^repos\/octo\/app\/issues\/(\d+)$/);
  if (!m) return { ok: false, stdout: '', stderr: 'gh: Not Found (HTTP 404)' };
  asked.read.push(Number(m[1]));
  return { ok: true, stdout: JSON.stringify({ number: Number(m[1]), title: `Issue ${m[1]}`, body: `Body of ${m[1]}\r\n`, state: 'open', labels: (labels[m[1]] || []).map((name) => ({ name })) }) };
});
tickets.useTrackers(() => [GH]);
ticketImport.useTrackers(() => [GH, OFF]);

const pendingTitles = () => todos.pending(Date.now()).map((t) => t.title);
const todoFor = (n) => todos.pending(Date.now()).find((t) => t.ticketRefs.some((r) => r.key === `octo/app#${n}`));

test('the first import brings in every ticket assigned to you, oldest first, each read with its description', async () => {
  assigned = [2, 1];
  assert.equal(await ticketImport.run(), 2);
  assert.deepEqual(pendingTitles(), ['Issue 1', 'Issue 2'], 'the newest is last, as to-dos are shown');
  const t = todoFor(1);
  assert.equal(t.notes, 'Body of 1');
  assert.equal(t.cwd, folder, "the tracker's folder");
  assert.deepEqual(t.ticketRefs, [{ key: 'octo/app#1', hint: 'github' }]);
  assert.deepEqual(
    tickets.forTodo(t).map((c) => [c.key, c.status]),
    [['octo/app#1', 'Open']],
    'its chip shows at once',
  );
  assert.equal(asked.list, 1, 'a tracker with Import off is never asked');
  const status = ticketImport.status()[GH.id];
  assert.deepEqual([status.added, status.error], [2, null]);
  assert.ok(status.at > 0);
  assert.deepEqual(store.read('imported', null).trackers[GH.id].keys, ['octo/app#1', 'octo/app#2'], 'kept on disk');
});

test("later imports bring in only new tickets, and never one whose to-do was changed or deleted", async () => {
  todos.edit(todoFor(1).id, { title: 'My own title', notes: 'Mine' });
  todos.remove(todoFor(2).id);
  asked.read = [];
  assigned = [3, 2, 1];
  assert.equal(await ticketImport.run(), 1);
  assert.deepEqual(asked.read, [3], 'only the new one is read');
  assert.deepEqual(pendingTitles(), ['My own title', 'Issue 3']);
  assert.equal(todos.pending(Date.now())[0].notes, 'Mine', 'not overwritten');
  assert.equal(await ticketImport.run(), 0);
  assert.equal(ticketImport.status()[GH.id].added, 0);
});

test("a ticket a to-do already has isn't imported, even after that to-do goes", async () => {
  const mine = todos.create({ title: 'Started by hand', tickets: 'https://github.com/octo/app/issues/4' }).todo;
  assigned = [4, 3, 2, 1];
  assert.equal(await ticketImport.run(), 0);
  todos.remove(mine.id);
  assert.equal(await ticketImport.run(), 0, 'it counts as seen');
  assert.equal(todoFor(4), undefined);
});

test('two imports at once run one after the other', async () => {
  assigned = [6, 5];
  const [a, b] = await Promise.all([ticketImport.run(), ticketImport.run()]);
  assert.deepEqual([a, b], [2, 0]);
});

test('a failure is kept for Settings, and the ticket is tried again next time', async () => {
  listing = { ok: false, stdout: '', stderr: 'HTTP 401: Bad credentials' };
  assert.equal(await ticketImport.run(), 0);
  assert.equal(ticketImport.status()[GH.id].error, "gh isn't signed in. Run gh auth login.");
  listing = { ok: true };
  assigned = [7];
  assert.equal(await ticketImport.run(), 1);
  assert.equal(ticketImport.status()[GH.id].error, null);
});

test("a folder that's gone is left out, so the to-do starts where others do", async () => {
  const gone = { ...GH, importFolder: path.join(home, 'gone') };
  ticketImport.useTrackers(() => [gone]);
  try {
    assigned = [8];
    assert.equal(await ticketImport.run(), 1);
    assert.equal(todoFor(8).cwd, null);
  } finally {
    ticketImport.useTrackers(() => [GH, OFF]);
  }
});

test('at 200 to-dos an import stops, says so, and brings the rest in once there is room', async () => {
  const filler = [];
  while (todos.pending(Date.now()).length < 200) filler.push(todos.create({ title: `Filler ${filler.length}` }).todo.id);
  assigned = [9];
  assert.equal(await ticketImport.run(), 0);
  assert.equal(ticketImport.status()[GH.id].error, 'There are already 200 to-dos.');
  todos.remove(filler[0]);
  assert.equal(await ticketImport.run(), 1);
  for (const id of filler) todos.remove(id);
});

test("once its ticket is done, an imported to-do that wasn't started is taken off; others stay", async () => {
  assigned = [12, 11, 10];
  assert.equal(await ticketImport.run(), 3);
  const started = todoFor(11);
  todos.started(started.id, '33333333-3333-4333-8333-333333333333');
  const byHand = todos.create({ title: 'Mine, by hand', tickets: 'octo/app#13' }).todo;
  // As the next lookups would find them: 10, 11 and 13 closed as completed,
  // 12 still open but no longer assigned to you.
  const closed = (n) => tickets.keep(GH, `octo/app#${n}`, { key: `octo/app#${n}`, title: `Issue ${n}`, status: 'Closed', category: 'done', assignee: null, url: `https://github.com/octo/app/issues/${n}` });
  [10, 11, 13].forEach(closed);
  assigned = [];
  await ticketImport.run();
  assert.equal(todoFor(10), undefined, 'done, and never started: taken off');
  assert.ok(todos.find(started.id), 'started: kept');
  assert.ok(todoFor(12), 'reassigned but not done: kept');
  assert.ok(todos.find(byHand.id), 'made by hand: kept');
  for (const id of [started.id, byHand.id, todoFor(12).id]) todos.remove(id);
});

test("an imported to-do not yet started is hidden while its ticket is in a status its tracker doesn't import from", async () => {
  assigned = [14];
  assert.equal(await ticketImport.run(), 1);
  const todo = todoFor(14);
  const byHand = todos.create({ title: 'Mine, by hand', tickets: 'octo/app#15' }).todo;
  const chips = (status) => [{ tracker: GH.id, status }];
  assert.equal(ticketImport.hidden(todo, chips('Open')), false, 'nothing unticked, nothing hidden');
  // GitHub has no statuses to untick; here it stands in for a tracker that does.
  ticketImport.useTrackers(() => [{ ...GH, skipStatuses: ['Open'] }, OFF]);
  try {
    assert.equal(ticketImport.hidden(todo, chips('Open')), true);
    assert.equal(ticketImport.hidden(todo, chips('In Review')), false, 'it shows once its ticket moves to a ticked status');
    assert.equal(ticketImport.hidden(byHand, chips('Open')), false, 'one made by hand always shows');
    assert.equal(ticketImport.hidden({ ...todo, startedAt: Date.now() }, chips('Open')), false, 'one started always shows');
    ticketImport.useTrackers(() => [{ ...GH, skipStatuses: ['Open'], import: false }, OFF]);
    assert.equal(ticketImport.hidden(todo, chips('Open')), false, 'nor with Import off, where its statuses are not shown');
  } finally {
    ticketImport.useTrackers(() => [GH, OFF]);
  }
  for (const id of [todo.id, byHand.id]) todos.remove(id);
});

test('a tracker that imports from a priority up leaves the rest until their priority rises', async () => {
  ticketImport.useTrackers(() => [{ ...GH, minPriority: 'high' }, OFF]);
  tickets.useTrackers(() => [{ ...GH, minPriority: 'high' }]);
  try {
    Object.assign(labels, { 20: ['P0'], 21: ['P2'], 22: [] });
    assigned = [22, 21, 20];
    assert.equal(await ticketImport.run(), 1);
    assert.ok(todoFor(20), 'Urgent is as pressing as High');
    assert.ok(!todoFor(21) && !todoFor(22), 'Normal, and no priority, are left');
    labels[21] = ['priority: high'];
    assert.equal(await ticketImport.run(), 1, 'not counted as seen, so imported once it rises');
    const todo = todoFor(21);
    const chip = (priority) => [{ tracker: GH.id, status: 'Open', priority }];
    assert.equal(ticketImport.hidden(todo, chip('high')), false);
    assert.equal(ticketImport.hidden(todo, chip('low')), true, 'hidden once it drops');
    assert.equal(ticketImport.hidden(todo, chip(undefined)), true, 'or loses its priority');
    assert.equal(ticketImport.hidden({ ...todo, priority: 'low' }, chip('low')), false, 'unless its to-do has one set by hand');
    assert.equal(ticketImport.hidden({ ...todo, startedAt: Date.now() }, chip('low')), false, 'one started always shows');
    for (const n of [20, 21]) todos.remove(todoFor(n).id);
  } finally {
    ticketImport.useTrackers(() => [GH, OFF]);
    tickets.useTrackers(() => [GH]);
  }
});

test('a removed tracker forgets what it imported', () => {
  ticketImport.forget(GH.id);
  assert.equal(ticketImport.status()[GH.id], undefined);
  assert.equal(store.read('imported', null).trackers[GH.id], undefined);
});
