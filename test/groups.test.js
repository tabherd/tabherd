'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.TABHERD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-'));
const groups = require('../lib/groups');

const root = path.join(os.tmpdir(), 'tabherd-groups');
const WORK = '11111111-1111-4111-8111-111111111111';
const API = '22222222-2222-4222-8222-222222222222';
const SESSION = '33333333-3333-4333-8333-333333333333';
const TODO = '44444444-4444-4444-8444-444444444444';

test('a session is in the group with the nearest folder that holds it', () => {
  const r = groups.setGroups([
    { id: WORK, name: 'Work', color: 'teal', folders: [path.join(root, 'work')] },
    { id: API, name: 'API', color: 'rose', folders: [path.join(root, 'work', 'api')] },
  ]);
  assert.ok(r.ok, r.error);
  const at = (...p) => groups.groupOf({ id: SESSION, cwd: path.join(root, ...p) });
  assert.deepEqual(at('work', 'site'), { group: WORK, placed: false });
  assert.deepEqual(at('work', 'api', 'src'), { group: API, placed: false }, 'the nearer folder wins');
  assert.deepEqual(at('work'), { group: WORK, placed: false }, 'the folder itself counts');
  assert.deepEqual(at('workshop'), { group: null, placed: false }, 'a name that only starts the same is outside');
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd: null }), { group: null, placed: false });
  if (process.platform === 'win32') assert.equal(groups.groupOf({ id: SESSION, cwd: path.join(root, 'WORK', 'site') }).group, WORK, 'in any case on Windows');
});

test('one put in a group, or in none, by hand stays there until it follows its folder again', () => {
  const cwd = path.join(root, 'work', 'site');
  assert.ok(groups.place(SESSION, API).ok);
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd }), { group: API, placed: true });
  assert.ok(groups.place(SESSION, null).ok);
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd }), { group: null, placed: true });
  assert.ok(groups.place(SESSION, 'auto').ok);
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd }), { group: WORK, placed: false });
  assert.ok(!groups.place(SESSION, '99999999-9999-4999-8999-999999999999').ok, 'not a group that exists');
  assert.ok(!groups.place('not-an-id', null).ok);
});

test("a to-do's session starts in the group the to-do was put in", () => {
  const started = '55555555-5555-4555-8555-555555555555';
  groups.place(TODO, API);
  groups.carry(TODO, started);
  assert.deepEqual(groups.groupOf({ id: started, cwd: os.homedir() }), { group: API, placed: true });
});

test("removing a group sends what was put in it back to following its folder", () => {
  groups.place(SESSION, API);
  assert.ok(groups.setGroups(groups.list().filter((g) => g.id !== API)).ok);
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd: path.join(root, 'work', 'api') }), { group: WORK, placed: false });
});

test("groups are checked before they're saved, and saved to disk", () => {
  const one = (g) => groups.setGroups([{ id: WORK, name: 'Work', color: 'teal', folders: [], ...g }]);
  assert.match(one({ name: '  ' }).error, /needs a name/);
  assert.match(one({ color: 'chartreuse' }).error, /colours/);
  assert.match(one({ folders: ['relative/path'] }).error, /full path/);
  assert.match(groups.setGroups([{ name: 'A', color: 'teal' }, { name: 'a', color: 'rose' }]).error, /already a group/);
  const home = one({ name: '  Home   stuff ', folders: ['~', '~'] });
  assert.ok(home.ok, home.error);
  assert.deepEqual(home.groups, [{ id: WORK, name: 'Home stuff', color: 'teal', folders: [os.homedir()], trackers: [], prefixes: [] }], 'tidied, ~ expanded, no repeats');
  const file = JSON.parse(fs.readFileSync(path.join(process.env.TABHERD_DATA_DIR, 'groups.json'), 'utf8'));
  assert.deepEqual(file.groups, home.groups);
});

test('a session with a ticket a group lists is in that group, whatever its folder', () => {
  const JIRA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const ZENDESK = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const OPS = '66666666-6666-4666-8666-666666666666';
  const SUPPORT = '77777777-7777-4777-8777-777777777777';
  const r = groups.setGroups([
    { id: WORK, name: 'Work', color: 'teal', folders: [path.join(root, 'work')] },
    { id: SUPPORT, name: 'Support', color: 'rose', trackers: [ZENDESK, JIRA], prefixes: ['tleeadams/tabherd'] },
    { id: OPS, name: 'Ops', color: 'orange', prefixes: ['ops', 'INFRA-'] },
  ]);
  assert.ok(r.ok, r.error);
  const cwd = path.join(root, 'work', 'site');
  const of = (...tickets) => groups.groupOf({ id: SESSION, cwd, tickets });
  assert.deepEqual(of({ tracker: JIRA, key: 'OPS-42' }), { group: OPS, placed: false, byTicket: 'OPS-42' }, 'its prefix ahead of its folder, and of its tracker');
  assert.deepEqual(of({ tracker: JIRA, key: 'INFRA-7' }), { group: OPS, placed: false, byTicket: 'INFRA-7' }, 'typed as INFRA-');
  assert.deepEqual(of({ tracker: JIRA, key: 'ABC-1' }), { group: SUPPORT, placed: false, byTicket: 'ABC-1' }, 'its tracker');
  assert.deepEqual(of({ tracker: ZENDESK, key: '#1234' }), { group: SUPPORT, placed: false, byTicket: '#1234' });
  assert.deepEqual(of({ tracker: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', key: 'tleeadams/tabherd#12' }), { group: SUPPORT, placed: false, byTicket: 'tleeadams/tabherd#12' }, 'its repository');
  assert.deepEqual(of({ tracker: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', key: 'ABC-1' }), { group: WORK, placed: false }, 'no group lists it, so its folder');
  assert.deepEqual(of({ tracker: JIRA, key: 'ABC-1' }, { tracker: JIRA, key: 'OPS-2' }), { group: SUPPORT, placed: false, byTicket: 'ABC-1' }, 'its first ticket that matches');
  assert.deepEqual(groups.groupOf({ id: SESSION, cwd: null, tickets: [{ tracker: JIRA, key: 'OPS-3' }] }).group, OPS, 'with no folder');
  assert.ok(groups.place(SESSION, WORK).ok);
  assert.deepEqual(of({ tracker: JIRA, key: 'OPS-42' }), { group: WORK, placed: true }, 'by hand still wins');
  assert.ok(groups.place(SESSION, 'auto').ok);
});

test("a group's tickets are checked, and a removed tracker leaves them", () => {
  const JIRA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const one = (g) => groups.setGroups([{ id: WORK, name: 'Work', color: 'teal', ...g }]);
  assert.match(one({ prefixes: ['not a prefix'] }).error, /isn't a key prefix/);
  assert.match(one({ prefixes: ['1ABC'] }).error, /isn't a key prefix/);
  assert.match(one({ trackers: ['../../etc'] }).error, /Not a tracker/);
  const saved = one({ trackers: [JIRA, JIRA], prefixes: ['ops', 'OPS', 'https://github.com/TLeeAdams/Tabherd', 'abc-'] });
  assert.ok(saved.ok, saved.error);
  assert.deepEqual(saved.groups[0], { id: WORK, name: 'Work', color: 'teal', folders: [], trackers: [JIRA], prefixes: ['OPS', 'tleeadams/tabherd', 'ABC'] }, 'tidied, no repeats');
  assert.ok(groups.dropTracker(JIRA).ok);
  assert.deepEqual(groups.list()[0].trackers, []);
});
