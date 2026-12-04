'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const zed = require('../lib/zed');
const { Transcript } = require('../lib/transcript');

const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const OTHER = 'bbbbbbbb-2222-4222-8222-222222222222';

// Zed's messages, as its agent saves them: each an enum case.
const user = (text) => ({ User: { id: 'u1', content: [{ Text: text }, { Mention: { uri: 'file:///x', content: 'not the prompt' } }] } });
const agent = (text, uses = [], results = {}) => ({
  Agent: {
    content: [{ Thinking: { text: 'hmm', signature: null } }, ...(text ? [{ Text: text }] : []), ...uses.map(([id, name, input]) => ({ ToolUse: { id, name, raw_input: JSON.stringify(input), input, is_input_complete: true } }))],
    tool_results: results,
    reasoning_details: null,
  },
});
const result = (id, name, text) => ({ [id]: { tool_use_id: id, tool_name: name, is_error: false, content: [{ Text: text }], output: null } });
const thread = (messages, more = {}) => ({ title: 'Fix the build', messages, updated_at: '2026-11-30T12:00:00Z', model: { provider: 'anthropic', model: 'claude-sonnet-4' }, cumulative_token_usage: { output_tokens: 42 }, version: '0.3.0', ...more });

test("a thread's prompts, replies and tools say whether it's still going", () => {
  const asked = zed.readThread(thread([user('Fix the build: https://github.com/acme/api/issues/12')]));
  assert.equal(asked.going, true, 'a prompt with no reply yet');
  assert.equal(asked.prompts, 1);
  assert.equal(asked.lastPrompt.text, 'Fix the build: https://github.com/acme/api/issues/12', 'mentions are left out');
  assert.equal(asked.model, 'claude-sonnet-4');
  assert.equal(asked.outputTokens, 42);
  assert.deepEqual(
    asked.ticketRefs.map((r) => r.key),
    ['acme/api#12'],
  );

  const tools = zed.readThread(thread([user('Fix it'), agent('Looking.', [['t1', 'terminal', { command: 'npm   test', cd: '.' }]], result('t1', 'terminal', 'ok'))]));
  assert.equal(tools.going, true, "its tools finished, so it's asked again");
  assert.deepEqual(tools.tools, [{ name: 'terminal', detail: 'npm test', at: null }]);
  assert.equal(tools.lastReply.text, 'Looking.');

  const done = zed.readThread(thread([user('Fix it'), agent('Looking.', [['t1', 'edit_file', { display_description: 'Fix the import', path: 'a.js' }]], result('t1', 'edit_file', 'ok')), agent('Fixed.'), 'Resume']));
  assert.equal(done.going, false, 'a reply with no tools ends the turn');
  assert.equal(done.lastReply.text, 'Fixed.');

  const cancelled = zed.readThread(thread([user('Fix it'), agent('', [['t1', 'terminal', { command: 'sleep 99' }]], result('t1', 'terminal', 'Tool canceled by user'))]));
  assert.equal(cancelled.going, false, 'a cancelled tool ends it');

  const legacy = zed.readThread({ messages: [{ role: 'user', segments: [{ type: 'text', text: 'Old prompt' }] }, { role: 'assistant', segments: [{ type: 'text', text: 'Old reply' }] }] });
  assert.equal(legacy.lastPrompt.text, 'Old prompt');
  assert.equal(legacy.lastReply.text, 'Old reply');
  assert.equal(legacy.going, false);
});

// node:sqlite and zstd came in Node 22.15; before it, there are no Zed cards.
const noSqlite = !zed.canRead() && "this Node has no node:sqlite or zstd, so it shows no Zed cards";

test('threads.db is read as Zed writes it, with the columns it has', { skip: noSqlite }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-zed-'));
  const file = path.join(dir, 'threads.db');
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('create table threads (id text primary key, summary text not null, updated_at text not null, data_type text not null, data blob not null, parent_id text, folder_paths text, folder_paths_order text, created_at text)');
  const insert = db.prepare('insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const json = Buffer.from(JSON.stringify(thread([user('Fix it'), agent('Fixed.')])));
  insert.run(ID, 'Fix the build', '2026-11-30T12:00:00+00:00', 'zstd', zlib.zstdCompressSync(json), null, '/work/acme/api\n/work/acme/web', '1,0', '2026-11-30T11:00:00+00:00');
  insert.run(OTHER, 'A subagent', '2026-11-30T12:05:00+00:00', 'json', json, ID, null, null, null);
  db.close();

  const read = new DatabaseSync(file, { readOnly: true });
  const metas = zed.readThreads(read);
  read.close();
  const first = metas.find((m) => m.id === ID);
  assert.equal(first.cwd, '/work/acme/web', 'the folder given first');
  assert.equal(first.createdAt, Date.parse('2026-11-30T11:00:00Z'));
  assert.equal(metas.find((m) => m.id === OTHER).parentId, ID);
  assert.equal(zed.decode('json', json).title, 'Fix the build');

  const found = zed.historyThreads(0, () => false, file);
  assert.deepEqual(
    found.map((f) => f.id),
    [ID],
    "a subagent's thread isn't one of its own",
  );
  assert.equal(found[0].thread.lastReply.text, 'Fixed.');
  assert.equal(zed.firstFolder('/b\n/a', 'x'), '/b', 'an order that makes no sense is ignored');

  // An older threads.db, before its folders and parents were kept.
  const old = path.join(dir, 'old.db');
  const odb = new DatabaseSync(old);
  odb.exec('create table threads (id text primary key, summary text not null, updated_at text not null, data_type text not null, data blob not null)');
  odb.prepare('insert into threads values (?, ?, ?, ?, ?)').run(ID, 'Old', '2026-01-01T00:00:00+00:00', 'json', json);
  odb.close();
  const oread = new DatabaseSync(old, { readOnly: true });
  assert.deepEqual(zed.readThreads(oread)[0].cwd, null);
  oread.close();
});

test("Zed.log says when each thread was prompted or cancelled, and when a turn failed", () => {
  const into = new Map();
  zed.noteLogLines(
    [
      `2026-11-30T07:00:00-05:00 INFO  [agent::agent] Received prompt request for session: ${ID}`,
      '2026-11-30T07:00:01-05:00 INFO  [agent::thread] Thread::send called with model: Claude Sonnet 4',
      `2026-11-30T07:00:09-05:00 INFO  [agent::agent] Cancelling on session: ${ID}`,
      '2026-11-30T07:01:00-05:00 ERROR [agent::thread] Turn execution failed: rate limited',
      'not a log line',
    ].join('\n'),
    into,
  );
  assert.equal(into.get(ID).promptAt, Date.parse('2026-11-30T12:00:00Z'));
  assert.equal(into.get(ID).cancelAt, Date.parse('2026-11-30T12:00:09Z'));
  assert.equal(into.get('').failedAt, Date.parse('2026-11-30T12:01:00Z'));
});

test("pmset's list says how many threads Zed is keeping the computer awake for", () => {
  const counts = zed.readAssertions(
    [
      'Listed by owning process:',
      '   pid 501(zed): [0x0001a2b30000c0de] 00:00:12 PreventUserIdleSystemSleep named: "Agent thread in progress"',
      '   pid 501(zed): [0x0001a2b30000c0df] 00:00:03 PreventUserIdleSystemSleep named: "Agent thread in progress"',
      '   pid 88(coreaudiod): [0x0001] 00:10:00 PreventUserIdleSystemSleep named: "com.apple.audio.context"',
    ].join('\n'),
  );
  assert.deepEqual([...counts], [[501, 2]]);
  assert.deepEqual([...zed.waitingThreads([ID, OTHER], 0)], [ID, OTHER], 'none held: all waiting');
  assert.deepEqual([...zed.waitingThreads([ID], 1)], [], 'one held for the one going');
  assert.deepEqual([...zed.waitingThreads([ID, OTHER], 1)], [], "one of two: can't tell which");
  assert.deepEqual([...zed.waitingThreads([ID], 1, 1)], [ID], "the one held is Claude Code's, working in Zed");
  assert.deepEqual([...zed.waitingThreads([ID], null)], [], "can't be told");
});

test("Zed's own program is told from its crash handler and its command", () => {
  assert.equal(zed.zedProgram('/Applications/Zed Preview.app/Contents/MacOS/zed'), '/Applications/Zed Preview.app/Contents/MacOS/zed');
  assert.equal(zed.zedProgram('/Applications/Zed.app/Contents/MacOS/zed --crash-handler /tmp/sock'), null);
  assert.equal(zed.zedProgram('/Applications/Zed.app/Contents/MacOS/cli /work'), null);
  assert.equal(zed.zedProgram('/home/me/.local/zed.app/libexec/zed-editor'), '/home/me/.local/zed.app/libexec/zed-editor');
  assert.equal(zed.zedProgram('/usr/bin/zeditor .'), null);
});

test("what Zed started is found through its parents, and Zed's command beside it", () => {
  // Zed (10) runs the agent server (20), which runs Claude Code (30).
  const table = new Map([
    [30, 20],
    [20, 10],
    [10, 1],
    [40, 1],
  ]);
  assert.deepEqual([...zed.hostOf([30, 40], table, new Set([10]))], [[30, 10]]);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-zed-cli-'));
  const app = path.join(dir, 'Zed.app', 'Contents', 'MacOS');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, 'zed'), '');
  fs.writeFileSync(path.join(app, 'cli'), '');
  assert.equal(zed.cliOf(path.join(app, 'zed')), path.join(app, 'cli'));
  const win = path.join(dir, 'Zed');
  fs.mkdirSync(path.join(win, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(win, 'bin', 'zed.exe'), '');
  assert.equal(zed.cliOf(path.join(win, 'Zed.exe')), path.join(win, 'bin', 'zed.exe'));
  const linux = path.join(dir, 'zed.app');
  fs.mkdirSync(path.join(linux, 'libexec'), { recursive: true });
  fs.mkdirSync(path.join(linux, 'bin'));
  fs.writeFileSync(path.join(linux, 'bin', 'zed'), '');
  assert.equal(path.resolve(zed.cliOf(path.join(linux, 'libexec', 'zed-editor'))), path.join(linux, 'bin', 'zed'));
});

test("cards are this run's threads, and say what Zed allows of their state", () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const running = [{ pid: 10, startedAt: now - 60 * 60 * 1000 }];
  const meta = (id, updatedAt, more = {}) => ({ id, title: `Thread ${id.slice(0, 4)}`, cwd: '/work/acme/api', updatedAt, createdAt: updatedAt - 1000, parentId: null, ...more });
  const threads = {
    [ID]: zed.readThread(thread([user('Fix it')])),
    [OTHER]: zed.readThread(thread([user('Explain it'), agent('Like so.')])),
  };
  const read = (id) => threads[id];

  // Going, then idle; one from before Zed started isn't this run's.
  let cards = zed.agentsFrom([meta(ID, now - 5000), meta(OTHER, now - 10000), meta('cccccccc-3333-4333-8333-333333333333', now - 2 * 60 * 60 * 1000)], running, { read, logs: new Map(), now });
  assert.deepEqual(
    cards.map((c) => [c.id, c.status]),
    [
      [ID, 'busy'],
      [OTHER, 'idle'],
    ],
  );
  assert.equal(cards[0].app, 'zed');
  assert.deepEqual(cards[0].actions, ['focus']);
  assert.equal(cards[0].pid, 10);
  assert.equal(cards[0].lastPrompt.text, 'Fix it');

  // macOS: Zed keeps the computer awake for none, so the one going waits for approval.
  cards = zed.agentsFrom([meta(ID, now - 5000)], running, { read, logs: new Map(), held: 0, now });
  assert.deepEqual([cards[0].status, cards[0].waitingFor], ['waiting', 'Approval']);

  // A turn that failed after the only thread going was prompted is that thread's.
  const logs = new Map([
    [ID, { promptAt: now - 6000, cancelAt: 0 }],
    ['', { failedAt: now - 1000 }],
  ]);
  cards = zed.agentsFrom([meta(ID, now - 5000)], running, { read, logs, now });
  assert.deepEqual([cards[0].status, cards[0].waitingFor], ['waiting', 'Its last turn failed']);

  // Cancelled after it was prompted: idle.
  cards = zed.agentsFrom([meta(ID, now - 5000)], running, { read, logs: new Map([[ID, { promptAt: now - 6000, cancelAt: now - 2000 }]]), now });
  assert.equal(cards[0].status, 'idle');

  // Prompted after the last save, before Zed saved the prompt: going.
  threads[OTHER] = zed.readThread(thread([user('Explain it'), agent('Like so.')]));
  cards = zed.agentsFrom([meta(OTHER, now - 10000)], running, { read, logs: new Map([[OTHER, { promptAt: now - 3000, cancelAt: 0 }]]), now });
  assert.equal(cards[0].status, 'busy');

  // Idle for over six hours, or a subagent's: no card. No Zed: no cards.
  const long = [{ pid: 10, startedAt: now - 24 * 60 * 60 * 1000 }];
  assert.deepEqual(zed.agentsFrom([meta(OTHER, now - 7 * 60 * 60 * 1000)], long, { read, logs: new Map(), now }), []);
  assert.deepEqual(zed.agentsFrom([meta(ID, now - 5000, { parentId: OTHER })], running, { read, logs: new Map(), now }), []);
  assert.deepEqual(zed.agentsFrom([meta(ID, now - 5000)], [], { read, logs: new Map(), now }), []);
});

test("Claude Code's transcript says when a turn has ended", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-zed-claude-')), 's.jsonl');
  const line = (e) => `${JSON.stringify({ timestamp: '2026-11-30T12:00:00Z', ...e })}\n`;
  fs.writeFileSync(
    file,
    line({ type: 'user', message: { role: 'user', content: 'Fix it' } }) +
      line({ type: 'assistant', message: { id: 'm1', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }] } }),
  );
  const t = new Transcript(file);
  t.update();
  assert.equal(t.summary().endedTurn, false, 'running a tool');
  fs.appendFileSync(
    file,
    line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'a.js' }] } }) +
      line({ type: 'assistant', message: { id: 'm2', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } }),
  );
  t.update();
  assert.equal(t.summary().endedTurn, true);
  fs.appendFileSync(file, line({ type: 'user', message: { role: 'user', content: 'And the tests?' } }));
  t.update();
  assert.equal(t.summary().endedTurn, false, 'asked again');
});
