'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

// Herdbell's folder, for the status files below.
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-herdbell-'));
process.env.HERDBELL_HOME = HOME;
const herdbell = require('../lib/herdbell');
const processes = require('../lib/processes');
const zed = require('../lib/zed');

const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER = 'bbbbbbbb-2222-4222-8222-222222222222';
const FOLDER = path.join(os.tmpdir(), 'work', 'acme', 'api');
// A process ID no process has, as a crashed bell's file gives: higher than
// any system gives out, as Linux's stop at 2^22, macOS's at 99999 and
// Windows' below 2^26. A process that has exited won't do: its ID can be
// given to another before the tests below read it, as Windows does in seconds.
const DEAD = 2 ** 30;

// A status file as a bell writes it, with this test as the bell's process.
const status = (more = {}) => ({
  herdbell: 1,
  bell: 'acme-bell',
  version: '0.3.1',
  thread: ID,
  agent: 'claude-code',
  title: 'Fix the login redirect',
  folder: FOLDER,
  state: 'working',
  waiting: null,
  error: null,
  changed: '2026-12-04T15:21:07Z',
  pid: process.pid,
  actions: {
    open: `acme-bell://thread/${ID}`,
    send: ['acme', 'send', ID],
    cancel: ['acme', 'cancel', ID],
  },
  ...more,
});

// Writes each bell's files afresh, from { bell: { name: file } }, where a
// file is an object to write as JSON, or text to write as it is.
function write(bells) {
  const dir = path.join(HOME, 'status');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [bell, files] of Object.entries(bells)) {
    fs.mkdirSync(path.join(dir, bell), { recursive: true });
    for (const [name, file] of Object.entries(files)) fs.writeFileSync(path.join(dir, bell, name), typeof file === 'string' ? file : JSON.stringify(file));
  }
}

const thread = (n) => `cccccccc-3333-4333-8333-00000000000${n}`;
const byId = (cards) => new Map(cards.map((c) => [c.id, c]));

test("Herdbell's folder is HERDBELL_HOME, or .herdbell in the home folder, and Herdbell Editor's is Zed's under its own name", async () => {
  assert.equal(herdbell.statusDir({ HERDBELL_HOME: path.join('x', 'bells') }, 'home'), path.join('x', 'bells', 'status'));
  assert.equal(herdbell.statusDir({}, 'home'), path.join('home', '.herdbell', 'status'));
  assert.equal(herdbell.statusDir(), path.join(HOME, 'status'));

  assert.deepEqual(herdbell.editorDataDirs('/Users/me', {}, 'darwin'), [path.join('/Users/me', 'Library', 'Application Support', 'Herdbell Editor')]);
  assert.deepEqual(herdbell.editorDataDirs('C:\\Users\\me', { LOCALAPPDATA: 'D:\\Local' }, 'win32'), [path.join('D:\\Local', 'Herdbell Editor')]);
  assert.deepEqual(herdbell.editorDataDirs('C:\\Users\\me', {}, 'win32'), [path.join('C:\\Users\\me', 'AppData', 'Local', 'Herdbell Editor')]);
  assert.deepEqual(herdbell.editorDataDirs('/home/me', {}, 'linux'), [path.join('/home/me', '.local', 'share', 'herdbell-editor')], 'with no Flatpak');
  assert.deepEqual(herdbell.editorDataDirs('/home/me', { XDG_DATA_HOME: '/data' }, 'linux'), [path.join('/data', 'herdbell-editor')]);
  assert.equal(zed.dataDirs('/home/me', {}, 'linux').length, 2, "Zed's own still has its Flatpak's");
});

test('each state shows as the other apps show theirs', async () => {
  write({
    'acme-bell': {
      'working.json': status({ thread: thread(1) }),
      'waiting.json': status({ thread: thread(2), state: 'waiting', waiting: { tool: 'terminal', detail: 'npm   test' } }),
      'question.json': status({ thread: thread(3), state: 'waiting', waiting: { tool: null, detail: null } }),
      'idle.json': status({ thread: thread(4), state: 'idle' }),
      'failed.json': status({ thread: thread(5), state: 'idle', error: 'Rate limited' }),
      'cancelled.json': status({ thread: thread(6), state: 'cancelled' }),
    },
  });
  const cards = byId((await herdbell.snapshot()).agents);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((n) => [cards.get(thread(n)).status, cards.get(thread(n)).waitingFor, cards.get(thread(n)).detail]),
    [
      ['busy', null, null],
      ['waiting', 'Approval: terminal npm test', null],
      ['waiting', 'Your answer', null],
      ['idle', null, null],
      ['waiting', 'Its last turn failed', 'Rate limited'],
      ['idle', null, null],
    ],
  );
  const c = cards.get(thread(1));
  assert.deepEqual(
    [c.app, c.bell, c.version, c.agentName, c.title, c.name, c.cwd, c.pid, c.statusSince],
    ['herdbell', 'acme-bell', '0.3.1', 'claude-code', 'Fix the login redirect', 'Fix the login redirect', FOLDER, process.pid, Date.parse('2026-12-04T15:21:07Z')],
  );
  assert.deepEqual(c.actions, ['focus', 'catch-up', 'stop']);
  assert.equal(c.kind, 'interactive');
});

test("a file that doesn't parse, of a format version not known, or whose process has gone, is skipped", async () => {
  write({
    'acme-bell': {
      'good.json': status({ thread: thread(1) }),
      'half.json': JSON.stringify(status({ thread: thread(2) })).slice(0, 40),
      'next.json': status({ thread: thread(3), herdbell: 2 }),
      'none.json': status({ thread: thread(4), herdbell: undefined }),
      'crashed.json': status({ thread: thread(5), pid: DEAD }),
      'odd.json': status({ thread: thread(6), state: 'compacting' }),
      'not-a-status.txt': status({ thread: thread(7) }),
    },
    // Not a bell's name.
    'Acme Bell': { 'x.json': status({ thread: thread(8) }) },
  });
  assert.deepEqual(
    (await herdbell.snapshot()).agents.map((c) => c.id),
    [thread(1)],
  );
});

test("fields and actions it doesn't know are ignored, and a bell's name is its folder's", async () => {
  write({
    'acme-bell': {
      'x.json': status({
        bell: 'someone-else',
        priority: 'high',
        waiting: { tool: 'edit', detail: 'a.js', risk: 'low' },
        state: 'waiting',
        actions: { open: `acme-bell://thread/${ID}`, archive: ['acme', 'archive', ID] },
        future: { nested: [1, 2, 3] },
      }),
    },
  });
  const [c] = (await herdbell.snapshot()).agents;
  assert.equal(c.bell, 'acme-bell');
  assert.equal(c.waitingFor, 'Approval: edit a.js');
  assert.deepEqual(c.actions, ['focus'], 'only the actions it has, of those it knows');
  assert.ok(!('priority' in c) && !('future' in c));
});

test('only a URL is opened as a link: never a path, a file, or a scheme that runs what it gets', async () => {
  assert.equal(herdbell.link(`herdbell-editor://agent/thread/${ID}`), `herdbell-editor://agent/thread/${ID}`);
  assert.equal(herdbell.link('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(herdbell.link('acme-bell://thread/a b"&c'), 'acme-bell://thread/a%20b%22&c', 'spaces and quotes escaped, as a URL has them');
  // Apps' own schemes, which is what bells register.
  for (const good of ['vscode://vscode.git/clone?url=x', 'vscode-insiders://file/x', 'zed://agent', 'msteams://l/chat']) assert.ok(herdbell.link(good), good);
  // Schemes whose handlers open files or run what they're given, on Windows
  // above all, refused on every system and in any case.
  for (const scheme of ['ms-msdt', 'ms-officecmd', 'MS-Word', 'ms-excel', 'ms-appinstaller', 'ms-settings', 'ms-its', 'vnd.ms-excel', 'search-ms', 'search', 'shell', 'hcp', 'its', 'mk', 'res', 'mhtml', 'jar', 'smb', 'vbscript', 'data', 'blob']) {
    assert.equal(herdbell.link(`${scheme}://x/y`), null, scheme);
  }
  for (const bad of [
    '/usr/bin/open',
    'C:\\Windows\\System32\\calc.exe',
    'C:/Windows/System32/calc.exe',
    '\\\\server\\share\\run.exe',
    'calc.exe',
    'file:///etc/passwd',
    'FILE://server/share/run.exe',
    'javascript://%0Aalert(1)',
    'search-ms:query=x&crumb=location:\\\\server\\share',
    'ms-msdt:/id PCWDiagnostic',
    'acme-bell://thread/a|b',
    "acme-bell://thread/it's",
    'acme-bell://thread\\..\\run.exe',
    'acme-bell:thread',
    42,
    null,
  ]) {
    assert.equal(herdbell.link(bad), null, String(bad));
  }
});

test("Catch up and Stop run the file's commands directly, with the prompt as one more argument, and Go to window opens its link", async () => {
  // A stand-in for the bell's command, which writes down the arguments it got.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-herdbell-cmd-'));
  const script = path.join(dir, 'bell.js');
  const out = path.join(dir, 'args.json');
  fs.writeFileSync(script, "require('fs').writeFileSync(process.argv[2], JSON.stringify(process.argv.slice(3)));\n");
  write({
    'acme-bell': {
      'x.json': status({ actions: { open: `acme-bell://thread/${ID}`, send: [process.execPath, script, out, 'send', ID], cancel: [process.execPath, script, out, 'cancel', ID] } }),
    },
  });
  const [card] = (await herdbell.snapshot()).agents;

  // Shell syntax of every kind, which a shell would act on.
  const prompt = `Catch me up: "quoted" 'too' $(whoami) \`id\` %PATH% & echo hi | more; done > x`;
  assert.deepEqual(await herdbell.act(card, 'catch-up', { prompt }), { ok: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), ['send', ID, prompt]);
  assert.deepEqual(await herdbell.act(card, 'stop', { prompt }), { ok: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), ['cancel', ID], 'Stop takes no prompt');

  const opened = [];
  const open = async (url) => (opened.push(url), { ok: true });
  assert.deepEqual(await herdbell.act(card, 'focus', { open }), { ok: true, raised: true, window: 'acme-bell' });
  assert.deepEqual(opened, [`acme-bell://thread/${ID}`]);

  // A failed command says so.
  write({ 'acme-bell': { 'x.json': status({ actions: { send: [process.execPath, '-e', "console.error('No such thread'); process.exit(3)"] } }) } });
  const [failing] = (await herdbell.snapshot()).agents;
  assert.deepEqual(await herdbell.act(failing, 'catch-up', { prompt }), { ok: false, error: "acme-bell's command failed: No such thread" });
});

test("a link that isn't a URL is refused, and Catch up waits while the thread does", async () => {
  write({ 'acme-bell': { 'x.json': status({ state: 'waiting', actions: { open: 'C:\\Windows\\System32\\calc.exe', send: ['acme', 'send', ID] } }) } });
  const [card] = (await herdbell.snapshot()).agents;
  assert.deepEqual(card.actions, ['catch-up'], 'no Go to window');
  assert.equal(card.link, null, 'nothing kept for Resume');
  const opened = [];
  const ran = [];
  const open = async (url) => (opened.push(url), { ok: true });
  const run = async (cmd) => (ran.push(cmd), { ok: true });
  assert.equal((await herdbell.act(card, 'focus', { open, run })).ok, false);
  assert.equal((await herdbell.act(card, 'catch-up', { prompt: 'Catch me up', open, run })).ok, false, 'waiting for an approval');
  assert.deepEqual([opened, ran], [[], []]);
});

test("nothing is run or opened once the bell's process has gone", async () => {
  write({ 'acme-bell': { 'x.json': status() } });
  const [card] = (await herdbell.snapshot()).agents;
  // The bell crashed after the card was shown, leaving its file.
  write({ 'acme-bell': { 'x.json': status({ pid: DEAD }) } });
  const opened = [];
  const ran = [];
  const open = async (url) => (opened.push(url), { ok: true });
  const run = async (cmd) => (ran.push(cmd), { ok: true });
  for (const name of ['focus', 'catch-up', 'stop']) {
    assert.deepEqual(await herdbell.act(card, name, { prompt: 'Catch me up', open, run }), { ok: false, error: 'That session is no longer running.' }, name);
  }
  assert.deepEqual([opened, ran], [[], []]);
  assert.deepEqual((await herdbell.snapshot()).agents, [], 'and it has no card');
  assert.equal((await herdbell.act(card, 'unload', { open, run })).ok, false, 'nor anything else');
});

test("History's Resume opens a closed thread's last link, whether or not its bell is running", async () => {
  const opened = [];
  const open = async (url) => (opened.push(url), { ok: true });
  const url = `herdbell-editor://agent/thread/${ID}`;
  // The thread's file is gone, and so may its bell be: the system starts the
  // bell's app through the link's scheme.
  assert.deepEqual(await herdbell.reopen({ link: url }, { open }), { ok: true });
  for (const bad of ['/usr/bin/open', 'ms-officecmd://x', null, undefined, { url, pid: process.pid }]) {
    assert.deepEqual(await herdbell.reopen({ link: bad }, { open }), { ok: false, error: 'It has no link to open it again with.' }, String(bad));
  }
  assert.deepEqual(opened, [url]);
});

test("a file whose process started at another time than it says is another process's PID, and skipped", async () => {
  const started = Date.parse('2026-12-04T09:02:44Z');
  const at = (ms) => async (pids) => new Map(pids.map((pid) => [pid, ms]));
  write({
    'acme-bell': {
      '1-started.json': status({ thread: thread(1), started: '2026-12-04T09:02:44Z' }),
      '2-none.json': status({ thread: thread(2) }),
      '3-unreadable.json': status({ thread: thread(3), started: 'soon' }),
    },
  });
  const shown = async (startTimes) => (await herdbell.snapshot({ startTimes })).agents.map((c) => c.id);
  assert.deepEqual(await shown(at(started + 1000)), [thread(1), thread(2), thread(3)], 'a second out is the same process');
  assert.deepEqual(await shown(at(started - 60 * 60 * 1000)), [thread(2), thread(3)], 'an hour out is another, and only files that say are checked');
  assert.deepEqual(await shown(at(null)), [thread(1), thread(2), thread(3)], "where the system can't say, a running process is enough");

  // Checked afresh before an action too.
  const [card] = (await herdbell.snapshot({ startTimes: at(started) })).agents;
  const ran = [];
  const run = async (cmd) => (ran.push(cmd), { ok: true });
  assert.deepEqual(await herdbell.act(card, 'stop', { run, startTimes: at(started - 60 * 60 * 1000) }), { ok: false, error: 'That session is no longer running.' });
  assert.deepEqual(await herdbell.act(card, 'stop', { run, startTimes: at(started + 2000) }), { ok: true });
  assert.deepEqual(ran, [['acme', 'cancel', ID]]);
});

test("this system's start time for a process is read, and a file is checked against it", async () => {
  const startedAt = Date.now() - process.uptime() * 1000;
  const info = await processes.query([process.pid]);
  assert.ok(Math.abs(info.get(process.pid).startedAt - startedAt) < 5000, 'when this test started');
  write({
    'acme-bell': {
      'now.json': status({ thread: thread(1), started: new Date(startedAt).toISOString() }),
      'earlier.json': status({ thread: thread(2), started: new Date(startedAt - 60 * 60 * 1000).toISOString() }),
    },
  });
  assert.deepEqual(
    (await herdbell.snapshot()).agents.map((c) => c.id),
    [thread(1)],
  );
});

test('Claude Code run by a bell keeps its own card, which takes the bell\'s state and actions', async () => {
  write({ 'herdbell-editor': { 'x.json': status({ bell: 'herdbell-editor', version: '1.31.0-hb.0.2.0', state: 'waiting', waiting: { tool: 'Bash', detail: 'npm test' } }) } });
  const none = { list: () => [], thread: () => null };
  const bells = herdbell.cardsFrom(await herdbell.readStatuses(), { editor: none });
  const claude = { app: 'claude', id: ID, pid: 4242, status: 'busy', background: true, entrypoint: 'sdk-ts', version: '2.1.0', tools: [{ name: 'Bash', detail: 'npm test' }] };
  const agents = herdbell.merge([claude, { app: 'codex', id: OTHER, status: 'idle' }], bells);
  assert.equal(agents.length, 2, 'no second card for it');
  assert.deepEqual(
    [agents[0].app, agents[0].bell, agents[0].entrypoint, agents[0].background, agents[0].status, agents[0].waitingFor, agents[0].version, agents[0].bellVersion, agents[0].pid],
    ['claude', 'herdbell-editor', 'herdbell-editor', false, 'waiting', 'Approval: Bash npm test', '2.1.0', '1.31.0-hb.0.2.0', 4242],
  );
  assert.deepEqual(agents[0].actions, ['focus', 'catch-up', 'stop']);
  assert.equal(agents[1].bell, undefined);
  assert.equal(herdbell.merge([], bells)[0].app, 'herdbell-editor', 'on its own, it has a card of its own');
  assert.equal(bells[0].prompts, 0, "without Herdbell Editor's threads.db, its state alone");
});

// node:sqlite and zstd came in Node 22.15; before it, Herdbell Editor's cards
// have their state alone.
const noSqlite = !zed.canRead() && 'this Node has no node:sqlite or zstd, so it reads no threads.db';

test("Herdbell Editor's threads have their prompts, replies, model and tools from its threads.db", { skip: noSqlite }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-herdbell-db-'));
  const file = path.join(dir, 'threads.db');
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('create table threads (id text primary key, summary text not null, updated_at text not null, data_type text not null, data blob not null, parent_id text, folder_paths text, folder_paths_order text, created_at text)');
  const json = {
    title: 'Fix the login redirect',
    model: { provider: 'anthropic', model: 'claude-sonnet-4' },
    messages: [
      { User: { id: 'u1', content: [{ Text: 'Fix the login redirect' }] } },
      { Agent: { content: [{ Text: 'Looking.' }, { ToolUse: { id: 't1', name: 'terminal', input: { command: 'npm test' } } }], tool_results: { t1: { content: [{ Text: 'ok' }] } } } },
    ],
  };
  db.prepare('insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(ID, 'Its own title', '2026-12-04T15:21:00+00:00', 'zstd', zlib.zstdCompressSync(Buffer.from(JSON.stringify(json))), null, FOLDER, '0', '2026-12-04T15:00:00+00:00');
  db.close();

  write({ 'herdbell-editor': { 'x.json': status({ bell: 'herdbell-editor', agent: 'zed', title: null }) } });
  const [c] = herdbell.cardsFrom(await herdbell.readStatuses(), { editor: zed.threadsDb(file) });
  assert.deepEqual(
    [c.app, c.status, c.title, c.model, c.prompts, c.lastPrompt.text, c.lastReply.text, c.lastReply.at, c.startedAt],
    ['herdbell-editor', 'busy', 'Its own title', 'claude-sonnet-4', 1, 'Fix the login redirect', 'Looking.', Date.parse('2026-12-04T15:21:00Z'), Date.parse('2026-12-04T15:00:00Z')],
  );
  assert.deepEqual(c.tools, [{ name: 'terminal', detail: 'npm test', at: null }], 'while it works');
  assert.equal(c.link, `acme-bell://thread/${ID}`, 'kept for Resume');
  assert.deepEqual(
    zed.threadsDb(file).history(0).map((t) => t.id),
    [ID],
    'and History reads it as it reads Zed\'s',
  );
});
