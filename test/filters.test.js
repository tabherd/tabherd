'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

process.env.TABHERD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-'));
const filters = require('../lib/filters');

test('until they are changed, the filters are the four the dashboard always had, Ticket done and Blocked', () => {
  assert.deepEqual(
    filters.list().map((f) => f.name),
    ['Todo', 'Needs you', 'Working', 'Idle', 'Ticket done', 'Blocked'],
  );
  assert.deepEqual(filters.list()[4].tickets, ['done', 'closed'], 'every ticket done, or cancelled');
  assert.deepEqual(filters.list()[4].statuses, [], 'whatever the session is doing');
  assert.equal(filters.list()[0].todos, true, 'Todo shows the to-dos too');
  assert.equal(filters.list()[0].manualTodos, true, 'and those written by hand');
  assert.ok(filters.list().slice(1, 5).every((f) => !f.todos && !f.manualTodos), 'the next four show none');
  const blocked = filters.list()[5];
  assert.deepEqual([blocked.blocked, blocked.tickets, blocked.statuses, blocked.todos, blocked.manualTodos], [['blocked'], [], [], true, false], 'sessions and to-dos with a blocked ticket; those written by hand have none');
  assert.deepEqual(filters.list()[2].statuses, ['working', 'shell'], 'Working counts Shell running, as it always has');
});

test('filters saved before Shell running stood apart pick it wherever they picked Working', () => {
  const old = { filters: [{ name: 'Busy', statuses: ['working'] }, { name: 'Waiting', statuses: ['needs'] }, { name: 'Any' }] };
  assert.deepEqual(
    filters.upgrade(old).map((f) => f.statuses),
    [['working', 'shell'], ['needs'], undefined, [], []],
  );
  const current = { version: 2, filters: [{ name: 'Busy', statuses: ['working'] }] };
  assert.deepEqual(filters.upgrade(current)[0].statuses, ['working'], 'a filter saved since then is left as it is');
});

test('Ticket done and Blocked are each added once to the filters saved before them', () => {
  const names = (saved) => filters.upgrade(saved).map((f) => f.name);
  assert.deepEqual(names({ version: 2, filters: [{ name: 'Mine' }] }), ['Mine', 'Ticket done', 'Blocked']);
  assert.deepEqual(names({ version: 2, filters: [{ name: ' ticket DONE ', tickets: ['done'] }] }), [' ticket DONE ', 'Blocked'], 'not beside one of the same name');
  const full = Array.from({ length: 12 }, (_, i) => ({ name: `F${i}` }));
  assert.equal(names({ version: 2, filters: full }).length, 12, 'not past the most there can be');
  assert.deepEqual(names({ version: 2, filters: full.slice(1) }).slice(-1), ['Ticket done'], 'with room for one, Ticket done, as it came first');
  assert.deepEqual(names({ version: 3, filters: [{ name: 'Mine' }] }), ['Mine', 'Blocked'], 'Ticket done deleted since stays gone');
  assert.deepEqual(names({ version: 4, filters: [{ name: 'Mine' }, { name: 'Ticket done' }] }), ['Mine', 'Ticket done', 'Blocked']);
  assert.deepEqual(names({ version: 4, filters: [{ name: 'BLOCKED' }] }), ['BLOCKED']);
  assert.deepEqual(names({ version: 5, filters: [{ name: 'Mine' }] }), ['Mine'], 'Blocked deleted since stays gone');
});

test('filters saved before Manual to-dos show the to-dos written by hand wherever they showed to-dos', () => {
  const old = { version: 3, filters: [{ name: 'Mine', todos: true }, { name: 'Sessions', todos: false }, { name: 'Any' }] };
  assert.deepEqual(filters.upgrade(old).map((f) => f.manualTodos), [true, undefined, undefined, false], 'and Blocked, added, shows none');
  assert.equal(filters.upgrade({ filters: [{ name: 'Older', todos: true }] })[0].manualTodos, true, 'and so do older ones');
  const current = { version: 4, filters: [{ name: 'Mine', todos: true, manualTodos: false }] };
  assert.equal(filters.upgrade(current)[0].manualTodos, false, 'one saved since then is left as it is');
});

test('a filter is cleaned as it is saved', () => {
  const r = filters.setFilters([
    { name: '  Work   stuff ', statuses: ['needs', 'busy', 'shell', 'needs'], apps: ['codex', 'emacs'], groups: ['abc', 'none', 7], tickets: ['done', 'merged', 'blocked', 'none', 'done'], blocked: ['unblocked', 'stuck', 'unblocked'], priorities: ['urgent', 'medium', 'high', 'urgent', 'none'], todos: 'yes', manualTodos: 1, text: '  api  ' },
  ]);
  assert.ok(r.ok, r.error);
  const [f] = r.filters;
  assert.match(f.id, /^[0-9a-f-]{36}$/, 'a new one gets an ID');
  assert.equal(f.name, 'Work stuff');
  assert.deepEqual(f.statuses, ['needs', 'shell'], 'only the statuses there are, once each');
  assert.deepEqual(f.apps, ['codex']);
  assert.deepEqual(f.groups, ['abc', 'none']);
  assert.deepEqual(f.tickets, ['done', 'none'], 'only the ticket statuses there are, once each');
  assert.deepEqual(f.blocked, ['unblocked'], 'blocked or not, once each');
  assert.deepEqual(filters.cleanFilter({ name: 'Older' }).filter.blocked, [], 'one saved before matches either');
  assert.deepEqual(f.priorities, ['urgent', 'high', 'none'], 'only the priorities there are, once each');
  assert.equal(f.todos, false, 'to-dos only when asked for with true');
  assert.equal(f.manualTodos, false, 'manual to-dos too');
  assert.equal(f.text, 'api');
  assert.deepEqual(filters.list(), r.filters, 'and kept');
});

test('a filter needs a name of its own', () => {
  assert.match(filters.setFilters([{ name: '  ' }]).error, /needs a name/);
  assert.match(filters.setFilters([{ name: 'all' }]).error, /All is already there/);
  assert.match(filters.setFilters([{ name: 'Mine' }, { name: 'MINE' }]).error, /already a filter called/);
  assert.match(filters.setFilters([{ name: 'x'.repeat(25) }]).error, /24 characters/);
  assert.match(filters.setFilters(Array.from({ length: 13 }, (_, i) => ({ name: `F${i}` }))).error, /Up to 12/);
  assert.equal(filters.list()[0].name, 'Work stuff', 'nothing changes when a save is refused');
});

test('every filter can go, leaving only All', () => {
  assert.ok(filters.setFilters([]).ok);
  assert.deepEqual(filters.list(), []);
});

// The page matches cards to filters and says what each shows, in
// public/app.js, which runs only in the browser: those functions are lifted
// out and run here as they're written.
function pageFunctions() {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const lift = (re) => app.match(re)[0];
  const code = [
    lift(/^const ticketStatus = [\s\S]*?^};$/m),
    lift(/^const blockedState = .*$/m),
    lift(/^const PRIORITY_ORDER = .*$/m),
    lift(/^function cardPriority\([\s\S]*?^}$/m),
    lift(/^function matchesFilter\([\s\S]*?^}$/m),
    lift(/^function describeFilter\([\s\S]*?^}$/m),
    '({ matchesFilter, describeFilter })',
  ].join('\n');
  return vm.runInNewContext(code, {
    filterStatus: (x) => x.status,
    tr: (s, vars = {}) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k]),
    anyOf: new Intl.ListFormat('en', { type: 'disjunction' }),
    FILTER_STATUSES: { needs: 'Needs you', idle: 'Idle' },
    FILTER_TICKETS: { todo: 'To do', progress: 'In progress', done: 'Done', closed: 'Cancelled', none: 'No ticket' },
    FILTER_BLOCKED: { blocked: 'Blocked', unblocked: 'Not blocked' },
    FILTER_PRIORITIES: { urgent: 'Urgent', high: 'High', normal: 'Normal', low: 'Low', none: 'No priority' },
    APPS: {},
    groupDef: () => null,
  });
}

const todoFilter = { id: 'Todo', statuses: ['needs', 'idle'], apps: [], groups: [], tickets: ['todo', 'progress'], todos: true, manualTodos: true, text: '' };
const ticket = (category) => ({ ticketRefs: [{ key: 'HYD-1' }], tickets: [{ key: 'HYD-1', category }] });
const handWritten = { title: 'Ask Chuck', ticketRefs: [] };

test('a to-do written by hand shows where the filter asks for manual to-dos, whatever tickets it picks', () => {
  const { matchesFilter: matches } = pageFunctions();
  assert.equal(matches(todoFilter, handWritten, true), true);
  assert.equal(matches({ ...todoFilter, manualTodos: false }, handWritten, true), false, 'Show to-dos alone leaves it out');
  assert.equal(matches({ ...todoFilter, todos: false }, handWritten, true), true, 'Manual to-dos alone is enough');
  const ticketDone = { ...todoFilter, statuses: [], tickets: ['done', 'closed'], manualTodos: false };
  assert.equal(matches(ticketDone, handWritten, true), false, 'never under a Done filter that does not ask for it');
  assert.equal(matches({ ...todoFilter, text: 'pricebook' }, handWritten, true), false, 'its words still have to match');
});

test('a to-do with tickets shows where the filter shows to-dos, going by its tickets', () => {
  const { matchesFilter: matches } = pageFunctions();
  assert.equal(matches(todoFilter, ticket('todo'), true), true);
  assert.equal(matches(todoFilter, ticket('done'), true), false, 'its tickets still have to match');
  assert.equal(matches({ ...todoFilter, todos: false }, ticket('todo'), true), false, 'Manual to-dos does not show it');
  assert.equal(matches(todoFilter, { ticketRefs: [{ key: 'HYD-1' }], tickets: [] }, true), false, 'a ticket not looked up yet is not no ticket');
  assert.equal(matches(todoFilter, { status: 'idle' }, false), false, 'a session with no ticket is still left out');
  assert.equal(matches(todoFilter, { status: 'idle', ...ticket('progress') }, false), true);
});

test('a filter can pick cards with a blocked ticket, whatever its status, or those without', () => {
  const { matchesFilter: matches, describeFilter: describe } = pageFunctions();
  const blocked = { statuses: [], apps: [], groups: [], tickets: [], blocked: ['blocked'], priorities: [], todos: true, manualTodos: false, text: '' };
  const chips = (...list) => ({ ticketRefs: [{ key: 'HYD-1' }], tickets: list.map(([category, isBlocked], i) => ({ key: `HYD-${i}`, category, ...(isBlocked ? { blocked: true } : {}) })) });
  assert.equal(matches(blocked, chips(['todo', true]), true), true, 'a to-do');
  assert.equal(matches(blocked, { status: 'idle', ...chips(['progress', false], ['todo', true]) }, false), true, 'a session, by any of its tickets');
  assert.equal(matches(blocked, { status: 'idle', ...chips(['progress', false]) }, false), false, 'none blocked');
  assert.equal(matches(blocked, { status: 'idle' }, false), false, 'no ticket, so none blocked');
  assert.equal(describe(blocked), 'Any status, Blocked, and to-dos with tickets');

  // Todo, without what's waiting on others: its tickets' statuses and Not blocked both have to match.
  const unblocked = { ...todoFilter, blocked: ['unblocked'] };
  assert.equal(matches(unblocked, chips(['todo', false]), true), true);
  assert.equal(matches(unblocked, chips(['todo', false], ['progress', true]), true), false, 'one blocked ticket is enough to leave it out');
  assert.equal(matches(unblocked, chips(['done', false]), true), false, 'its tickets still have to match');
  assert.equal(matches(unblocked, { status: 'idle', ...chips(['progress', false]) }, false), true);
  assert.equal(matches(unblocked, handWritten, true), true, 'a to-do written by hand, under Manual to-dos, whatever tickets it picks');
  assert.equal(matches({ ...unblocked, blocked: ['blocked', 'unblocked'] }, chips(['todo', true]), true), true, 'both ticked, either');
  assert.equal(matches({ ...unblocked, blocked: undefined }, chips(['todo', true]), true), true, 'one saved before, either');
  assert.equal(describe({ ...unblocked, tickets: [] }), 'Needs you or Idle, Not blocked, and to-dos');
});

test("a card's priority is its to-do's, set by hand, else its most pressing ticket's", () => {
  const { matchesFilter: matches, describeFilter: describe } = pageFunctions();
  const pressing = { ...todoFilter, statuses: [], tickets: [], priorities: ['urgent', 'high'] };
  const chips = (...priorities) => ({ ticketRefs: [{ key: 'HYD-1' }], tickets: priorities.map((priority, i) => ({ key: `HYD-${i}`, category: 'todo', priority })) });
  assert.equal(matches(pressing, chips('low', 'high'), true), true, 'its most pressing ticket');
  assert.equal(matches(pressing, chips('low', undefined), true), false);
  assert.equal(matches(pressing, { ...chips('low'), priority: 'urgent' }, true), true, 'set by hand, ahead of its tickets');
  assert.equal(matches(pressing, { ...chips('urgent'), priority: 'low' }, true), false, 'even when lower');
  assert.equal(matches(pressing, { ...handWritten, priority: 'high' }, true), true, 'written by hand, with a priority');
  assert.equal(matches(pressing, { status: 'idle', ...chips('normal'), todo: { priority: 'urgent' } }, false), true, "a session goes by its to-do's");
  assert.equal(matches(pressing, { status: 'idle', ...chips('urgent'), priority: 'low' }, false), true, "a session's own fields aren't a to-do's");
  assert.equal(matches({ ...pressing, priorities: ['none'] }, handWritten, true), true, 'no priority');
  assert.equal(matches({ ...pressing, priorities: [] }, chips('low'), true), true, 'none ticked, any');
  assert.equal(describe({ ...pressing, todos: false, manualTodos: false }), 'Any status, priority: Urgent or High');
});

test('a filter says which to-dos it shows', () => {
  const { describeFilter: describe } = pageFunctions();
  const plain = { ...todoFilter, tickets: [] };
  assert.equal(describe(plain), 'Needs you or Idle, and to-dos', 'both kinds are all of them');
  assert.equal(describe({ ...plain, manualTodos: false }), 'Needs you or Idle, and to-dos with tickets');
  assert.equal(describe({ ...plain, todos: false }), 'Needs you or Idle, and manual to-dos');
  assert.equal(describe({ ...plain, todos: false, manualTodos: false }), 'Needs you or Idle');
});
