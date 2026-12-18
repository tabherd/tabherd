'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.TABHERD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-'));
const forgotten = require('../lib/forgotten');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 18, 9, 30).getTime();
const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';
const T1 = 'aaaaaaaa-1111-4111-8111-111111111111';
const T2 = 'bbbbbbbb-2222-4222-8222-222222222222';

const agents = () => [
  { id: ID1, app: 'claude', name: 'fix login', cwd: '/work/acme/api', status: 'waiting', statusSince: NOW - 20 * MIN },
  { id: ID2, app: 'codex', title: 'docs', cwd: '/work/acme/docs', status: 'idle', statusSince: NOW - 5 * HOUR },
  // Not long enough, a background run, and ComfyUI's job.
  { id: ID3, app: 'claude', name: 'new', status: 'waiting', statusSince: NOW - 5 * MIN },
  { id: 'bg', app: 'claude', background: true, status: 'idle', statusSince: NOW - DAY },
  { id: 'comfy:1:2', app: 'comfy', status: 'idle', statusSince: NOW - DAY },
];
const todos = () => [
  { id: T1, title: 'Write the release notes', createdAt: NOW - 4 * DAY, tickets: [] },
  { id: T2, title: 'Fix the outage', createdAt: NOW - HOUR, tickets: [{ key: 'OPS-7', category: 'progress' }] },
  { id: 'cccccccc-3333-4333-8333-333333333333', title: 'New', createdAt: NOW - HOUR, tickets: [] },
];
const closed = () => [
  { id: 'dddddddd-4444-4444-8444-444444444444', app: 'claude', name: 'migrate db', closedAt: NOW - DAY },
  { id: 'eeeeeeee-5555-4555-8555-555555555555', name: 'done one', closedAt: NOW - DAY },
  { id: 'ffffffff-6666-4666-8666-666666666666', name: 'long ago', closedAt: NOW - 5 * DAY },
  { id: '99999999-7777-4777-8777-777777777777', name: 'review', background: true, closedAt: NOW - HOUR },
];
const ctx = (over = {}) => ({ agents: agents(), todos: todos(), closed: closed(), isComplete: (id) => id.startsWith('eeee'), now: NOW, ...over });

test('it notes what the dashboard shows that may have been forgotten', () => {
  const items = forgotten.noticed(ctx());
  assert.deepEqual(
    items.map((i) => [i.kind, i.title]),
    [
      ['waiting', 'fix login'],
      ['idle', 'docs'],
      ['closed', 'migrate db'],
      ['todo', 'Write the release notes'],
      ['ticket', 'Fix the outage'],
    ],
  );
  assert.equal(items.find((i) => i.kind === 'ticket').ticket, 'OPS-7');
});

test("it's due once a day, from its time, while it's on", () => {
  const on = { forgotCheck: true, forgotTime: '09:00' };
  assert.equal(forgotten.due({ ...on, forgotCheck: false }, NOW), false);
  assert.equal(forgotten.due({ ...on, forgotTime: '10:00' }, NOW), false);
  assert.equal(forgotten.due(on, NOW), true);
});

// A stand-in for claude-run, recording what it was asked.
function standIn({ answer = { ok: true, value: { items: [] } }, connectors } = {}) {
  const asked = [];
  return {
    asked,
    connectors: async () =>
      connectors || {
        ok: true,
        connectors: [{ name: 'claude.ai Slack', status: 'connected', tools: ['mcp__claude_ai_Slack__slack_search_public', 'mcp__claude_ai_Slack__slack_send_message'] }],
      },
    ask: async (opts) => {
      asked.push(opts);
      return typeof answer === 'function' ? answer(opts) : answer;
    },
  };
}

test('without connectors, Claude is never asked', async () => {
  const run = standIn();
  assert.deepEqual(await forgotten.check(ctx(), { sources: [] }, run), { ok: true, error: null });
  assert.equal(run.asked.length, 0);
  assert.equal(forgotten.due({ forgotCheck: true, forgotTime: '09:00' }, NOW), false, 'not again the same day');
  assert.equal(forgotten.due({ forgotCheck: true, forgotTime: '09:00' }, NOW + DAY), true, 'but the next');
  assert.equal(forgotten.current(ctx()).items.length, 5);
});

test("what it noted drops off once it's dealt with", () => {
  const later = ctx();
  later.agents[0].status = 'busy';
  later.todos[0].startedAt = NOW;
  const kinds = forgotten.current(later).items.map((i) => i.kind);
  assert.deepEqual(kinds, ['idle', 'closed', 'ticket']);
});

test("Claude searches the connectors' read-only tools, and is told what's already on the list", async () => {
  const run = standIn({
    answer: {
      ok: true,
      value: {
        items: [
          { source: 'claude.ai Slack', title: 'Send Sam the deck', reason: 'Sam asked on Monday', link: 'https://acme.slack.com/archives/C1/p1', ref: 'C1/p1', from: 'Sam' },
          { source: 'claude.ai Slack', title: 'Bad link', reason: 'x', link: 'javascript:alert(1)', ref: 'C1/p2' },
          { source: '', title: 'No source', reason: 'x', ref: 'x' },
        ],
      },
    },
  });
  const r = await forgotten.check(ctx({ now: NOW + DAY }), { sources: ['claude.ai Slack'] }, run);
  assert.deepEqual(r, { ok: true, error: null });
  const [opts] = run.asked;
  assert.deepEqual(opts.tools, ['mcp__claude_ai_Slack__slack_search_public'], 'not the tool that sends');
  assert.match(opts.prompt, /Write the release notes/);
  assert.match(opts.prompt, /OPS-7/);
  assert.match(opts.prompt, /fix login \(in \/work\/acme\/api\)/);
  const found = forgotten.current(ctx({ now: NOW + DAY })).items.filter((i) => i.kind === 'found');
  assert.deepEqual(
    found.map((i) => [i.title, i.link, i.from]),
    [
      ['Send Sam the deck', 'https://acme.slack.com/archives/C1/p1', 'Sam'],
      ['Bad link', '', ''],
    ],
  );
});

test("a dismissed item stays dismissed, even when it's found again", async () => {
  forgotten.dismiss('found:claude.ai Slack:C1/p2');
  const titles = () => forgotten.current(ctx()).items.filter((i) => i.kind === 'found').map((i) => i.title);
  assert.deepEqual(titles(), ['Send Sam the deck']);
  const run = standIn({ answer: { ok: true, value: { items: [{ source: 'claude.ai Slack', title: 'Bad link', reason: 'x', ref: 'C1/p2' }] } } });
  await forgotten.check(ctx({ now: NOW + 2 * DAY }), { sources: ['claude.ai Slack'] }, run);
  assert.deepEqual(titles(), ['Send Sam the deck'], "what was found before stays, as each search only looks since the last");
});

test('what was found goes after three weeks, if not dismissed before', async () => {
  await forgotten.check(ctx({ now: NOW + 25 * DAY }), { sources: [] }, standIn());
  assert.deepEqual(forgotten.current(ctx()).items.filter((i) => i.kind === 'found'), []);
});

test('a failed search keeps what was found before and is tried again within the hour', async () => {
  await forgotten.check(
    ctx({ now: NOW + 3 * DAY }),
    { sources: ['claude.ai Slack'] },
    standIn({ answer: { ok: true, value: { items: [{ source: 'claude.ai Slack', title: 'Reply to Kim', reason: 'x', ref: 'C2' }] } } }),
  );
  const r = await forgotten.check(ctx({ now: NOW + 4 * DAY }), { sources: ['claude.ai Slack'] }, standIn({ answer: { ok: false, error: 'Not logged in' } }));
  assert.deepEqual(r, { ok: false, error: 'Not logged in' });
  const now = forgotten.current(ctx());
  assert.equal(now.error, 'Not logged in');
  assert.ok(now.items.some((i) => i.title === 'Reply to Kim'));
  const on = { forgotCheck: true, forgotTime: '09:00' };
  assert.equal(forgotten.due(on, NOW + 4 * DAY + 30 * MIN), false);
  assert.equal(forgotten.due(on, NOW + 4 * DAY + HOUR), true);
});

test("connectors with no read-only tools, or that the account doesn't have, aren't searched, and it says so", async () => {
  const sendOnly = { ok: true, connectors: [{ name: 'Post', status: 'connected', tools: ['mcp__Post__send'] }] };
  const run = standIn({ connectors: sendOnly });
  const r = await forgotten.check(ctx({ now: NOW + 5 * DAY }), { sources: ['Post'] }, run);
  assert.equal(run.asked.length, 0);
  assert.match(r.error, /None of Post has tools that only read/);
  const r2 = await forgotten.check(ctx({ now: NOW + 6 * DAY }), { sources: ['claude.ai Slack', 'Gone'] }, standIn());
  assert.match(r2.error, /doesn't have Gone/);
});
