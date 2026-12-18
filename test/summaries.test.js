'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.TABHERD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-'));
const summaries = require('../lib/summaries');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOW = new Date(2026, 11, 18, 10, 0).getTime();
const G1 = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const G2 = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const ctx = (over = {}) => ({
  groups: [
    { id: G1, name: 'Acme API', color: 'teal' },
    { id: G2, name: 'Docs', color: 'plum' },
  ],
  agents: [
    {
      id: 'a1', app: 'claude', group: G1, name: 'fix login', cwd: '/work/acme/api', gitBranch: 'feature/login', status: 'waiting', waitingFor: 'Approval', statusSince: NOW - 12 * MIN,
      lastPrompt: { text: 'Fix the login timeout' }, lastReply: { text: 'I need to run the migration.' }, tickets: [{ key: 'API-12', title: 'Login times out', status: 'In Progress' }],
    },
    { id: 'a2', app: 'codex', status: 'busy', statusSince: NOW - 3 * MIN, cwd: '/tmp/scratch', lastPrompt: { text: 'Try a thing' } },
    { id: 'm', app: 'ollama', kind: 'model', status: 'idle' },
  ],
  todos: [{ id: 't1', group: G1, title: 'Write the release notes', createdAt: NOW - 2 * HOUR, priority: 'high', tickets: [] }],
  closed: [
    { id: 'c1', group: G1, name: 'add metrics', closedAt: NOW - HOUR, completedAt: NOW - HOUR },
    { id: 'c2', group: G1, name: 'old', closedAt: NOW - 30 * HOUR },
  ],
  now: NOW,
  ...over,
});

function standIn(answer) {
  const asked = [];
  return { asked, ask: async (opts) => (asked.push(opts), typeof answer === 'function' ? answer(opts) : answer) };
}

test("each group's brief has its sessions, to-dos and the day's closed sessions; empty groups have none", () => {
  const b = summaries.briefs(ctx());
  assert.deepEqual([...b.keys()], [G1, 'none']);
  const acme = b.get(G1);
  assert.equal(acme.sessions.length, 1);
  assert.match(acme.sessions[0], /Session "fix login": waiting on the user for 12 min \(Approval\), claude, in \/work\/acme\/api, branch feature\/login/);
  assert.match(acme.sessions[0], /Tickets: API-12 "Login times out" \(In Progress\)/);
  assert.match(acme.sessions[0], /Last reply: I need to run the migration\./);
  assert.match(acme.todos[0], /To-do "Write the release notes": not started, priority high/);
  assert.deepEqual(acme.closed, ['- "add metrics" closed 1 h ago, marked complete']);
  assert.equal(b.get('none').sessions.length, 1, "a model isn't a session");
});

test('off, or before its interval, it is not due', () => {
  assert.equal(summaries.due({ summaryMinutes: 0 }, NOW), false);
  assert.equal(summaries.due({ summaryMinutes: 15 }, NOW), true, 'never written');
});

test('Claude is asked about every group with no tools, and its answers kept by group', async () => {
  const run = standIn((opts) => ({
    ok: true,
    value: {
      groups: [
        { id: G1, headline: 'Login fix waits on you.', now: ['fix login: waiting for approval to run the migration'], next: ['Write the release notes (high)'] },
        { id: 'none', headline: 'A scratch experiment.', now: ['Trying a thing in /tmp/scratch'], next: [] },
        { id: 'made-up', headline: 'x', now: [], next: [] },
      ],
    },
  }));
  assert.deepEqual(await summaries.write(ctx(), {}, run), { ok: true, error: null, written: 2 });
  const [opts] = run.asked;
  assert.equal(opts.tools, undefined);
  assert.match(opts.prompt, new RegExp(`## Group ${G1}: Acme API`));
  assert.match(opts.prompt, /## Group none: No group/);
  const now = summaries.current();
  assert.deepEqual(Object.keys(now.groups).sort(), [G1, 'none'].sort());
  assert.deepEqual(now.groups[G1], { headline: 'Login fix waits on you.', now: ['fix login: waiting for approval to run the migration'], next: ['Write the release notes (high)'], writtenAt: NOW });
  assert.equal(summaries.due({ summaryMinutes: 15 }, NOW + 10 * MIN), false);
  assert.equal(summaries.due({ summaryMinutes: 15 }, NOW + 15 * MIN), true);
});

test("a group is written again only once something in it has changed, not just the time", async () => {
  const run = standIn({ ok: true, value: { groups: [{ id: 'none', headline: 'Still trying.', now: [], next: [] }] } });
  const later = ctx({ now: NOW + 20 * MIN });
  later.agents[1].lastPrompt = { text: 'Try another thing' };
  assert.deepEqual(await summaries.write(later, {}, run), { ok: true, error: null, written: 1 });
  assert.doesNotMatch(run.asked[0].prompt, /Acme API/);
  assert.equal(summaries.current().groups[G1].headline, 'Login fix waits on you.', 'kept as it was');
  const again = standIn({ ok: true, value: { groups: [] } });
  assert.deepEqual(await summaries.write(ctx({ now: NOW + 40 * MIN, agents: later.agents }), {}, again), { ok: true, error: null, written: 0 });
  assert.equal(again.asked.length, 0, 'nothing changed, so Claude is not asked');
  await summaries.write(ctx({ now: NOW + 41 * MIN, agents: later.agents }), { force: true }, again);
  assert.equal(again.asked.length, 1, 'Refresh writes them all');
});

test('a failed run keeps the summaries, says why, and is tried again in ten minutes', async () => {
  const later = ctx({ now: NOW + HOUR });
  later.todos = [];
  const r = await summaries.write(later, {}, standIn({ ok: false, error: 'Not logged in' }));
  assert.deepEqual(r, { ok: false, error: 'Not logged in', written: 0 });
  assert.equal(summaries.current().error, 'Not logged in');
  assert.ok(summaries.current().groups[G1]);
  assert.equal(summaries.due({ summaryMinutes: 60 }, NOW + HOUR + 5 * MIN), false);
  assert.equal(summaries.due({ summaryMinutes: 60 }, NOW + HOUR + 10 * MIN), true);
});

test("a group that's emptied loses its summary", async () => {
  const empty = ctx({ now: NOW + 2 * HOUR, agents: [], todos: [], closed: [] });
  await summaries.write(empty, {}, standIn({ ok: true, value: { groups: [] } }));
  assert.deepEqual(summaries.current().groups, {});
});
