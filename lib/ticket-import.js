'use strict';

// To-dos imported from the trackers whose Import is on: each ticket assigned
// to you that isn't done becomes a to-do, once. Which tickets each tracker
// has imported is kept in imported.json, so a to-do that's changed, started
// or deleted is never made again. Imports when the server starts, then every
// few minutes, as Settings → Tickets says. See docs/ticket-links.md.

const fs = require('fs');
const store = require('./store');
const settings = require('./settings');
const trackers = require('./trackers');
const tickets = require('./tickets');
const todos = require('./todos');
const ticketRefs = require('./ticket-refs');

// The keys kept for each tracker, newest last: far more than one import brings.
const MAX_KEYS = 5000;
const MINUTE = 60 * 1000;

// The trackers in Settings → Tickets; tests give their own.
let trackerList = () => settings.get().trackers || [];
const useTrackers = (fn) => {
  trackerList = fn;
};

// By tracker ID: { keys, at, added, error }, the tickets it's imported and
// how its last import went.
function load() {
  const saved = store.read('imported', null);
  const out = {};
  for (const [id, r] of Object.entries(saved?.trackers || {})) {
    if (!/^[0-9a-f-]{36}$/i.test(id) || !r || !Array.isArray(r.keys)) continue;
    out[id] = {
      keys: r.keys.filter((k) => typeof k === 'string' && k.length <= 200).slice(-MAX_KEYS),
      at: Number(r.at) || 0,
      added: Number(r.added) || 0,
      error: typeof r.error === 'string' ? r.error : null,
    };
  }
  return out;
}

let imported = load();

function save() {
  try {
    store.write('imported', { trackers: imported });
    return null;
  } catch (err) {
    return `Couldn't save what was imported: ${err.message}`;
  }
}

// The ref a link to the ticket gives, so the to-do's ticket is looked up in
// this tracker: a Jira or Zendesk one by its address.
function refFor(t, key) {
  if (t.type === 'linear' || t.type === 'github') return { key, hint: t.type };
  return { key, hint: `host:${new URL(t.url).hostname.toLowerCase()}` };
}

// Whether a ticket is as pressing as the tracker's least priority it
// imports. With one set, a ticket with no priority isn't.
function pressing(t, ticket) {
  if (!t.minPriority) return true;
  const rank = trackers.PRIORITIES.indexOf(ticket.priority);
  return rank !== -1 && rank <= trackers.PRIORITIES.indexOf(t.minPriority);
}

// Whether a to-do already has the ticket, imported or added by hand.
function onTodo(t, key) {
  return todos.ticketed().some((todo) => {
    const github = t.type === 'github' ? ticketRefs.repoOf(todo.cwd).github : null;
    return todo.ticketRefs.some((ref) => tickets.where(ref, [t], github).some((x) => x.key === key));
  });
}

// Imports one tracker's new tickets, oldest first, so the newest to-do is
// last, as they're shown. Answers how many to-dos it added.
async function importFrom(t) {
  const r = imported[t.id] || (imported[t.id] = { keys: [], at: 0, added: 0, error: null });
  const done = (added, error = null) => {
    Object.assign(r, { at: Date.now(), added, error });
    r.keys = r.keys.slice(-MAX_KEYS);
    const failed = save();
    if (failed) r.error = failed;
    return added;
  };
  const listed = await trackers.assigned(t);
  if (!listed.ok) return done(0, listed.error);
  const seen = new Set(r.keys);
  // One less pressing than the tracker imports isn't counted as seen, so
  // it's imported once its priority rises.
  const fresh = listed.tickets.filter((x) => !seen.has(x.key) && pressing(t, x)).reverse();
  // A folder that's gone is left out, so its to-dos start where others do.
  const cwd = t.importFolder && fs.existsSync(t.importFolder) ? t.importFolder : null;
  let added = 0;
  for (const found of fresh) {
    if (onTodo(t, found.key)) {
      r.keys.push(found.key);
      continue;
    }
    const read = await trackers.read(t, found.key, { description: true });
    // Gone since it was listed: it's asked about again next time.
    if (read.missing) continue;
    if (!read.ok) return done(added, read.error);
    const { description, ...ticket } = read.ticket;
    const made = todos.create(tickets.asTodo(ticket, description), { cwd, ticketRefs: [refFor(t, found.key)] });
    if (!made.ok) return done(added, made.error);
    tickets.keep(t, found.key, ticket);
    r.keys.push(found.key);
    added++;
  }
  return done(added);
}

// The tracker that imported a to-do: one whose ticket is the only one it
// has, as the import gave it, and that tracker imported. Null for one made
// by hand.
function importer(todo, list = trackerList()) {
  if (todo.ticketRefs.length !== 1) return null;
  const ref = todo.ticketRefs[0];
  return list.find((x) => imported[x.id]?.keys.includes(ref.key) && JSON.stringify(refFor(x, ref.key)) === JSON.stringify({ key: ref.key, hint: ref.hint })) || null;
}

// Takes off imported to-dos that haven't been started and whose ticket is
// done or closed: once it's done, its to-do isn't needed. To-dos made by
// hand, or started, are left alone. Answers how many went.
function tidy() {
  const list = trackerList();
  let removed = 0;
  for (const todo of todos.pending(Date.now())) {
    if (todo.startedAt || !importer(todo, list)) continue;
    const chips = tickets.forTodo(todo);
    if (chips.length && chips.every((c) => c.category === 'done' || c.category === 'closed') && todos.remove(todo.id).ok) removed++;
  }
  return removed;
}

// Whether a to-do, with its ticket chips, is hidden: it was imported and
// hasn't been started, and its ticket is in a status its tracker no longer
// imports from, or less pressing than it imports. Its ticket is still looked
// up, so it shows again once that moves to a ticked status or its priority
// rises. A priority set on the to-do by hand keeps it shown.
function hidden(todo, chips) {
  if (todo.startedAt) return false;
  const t = importer(todo);
  if (!t?.import || (!t.skipStatuses?.length && !t.minPriority)) return false;
  const chip = chips.find((c) => c.tracker === t.id);
  if (!chip) return false;
  return Boolean(t.skipStatuses?.includes(chip.status) || (!todo.priority && !pressing(t, chip)));
}

// Called once to-dos are added or taken off, to show it.
let changed = () => {};
// Imports run one after another, never two at once.
let chain = Promise.resolve();

// Takes off to-dos whose tickets are done, then imports from every tracker
// whose Import is on, or only the one with ID `only`. Answers how many
// to-dos were added.
function run(only = null) {
  const next = chain.then(async () => {
    const removed = tidy();
    let added = 0;
    for (const t of trackerList().filter((x) => x.import && (!only || x.id === only))) added += await importFrom(t);
    if (added || removed) changed();
    return added;
  });
  chain = next.catch(() => {});
  return next;
}

let timer = null;

// The next import, as many minutes from now as Settings says.
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(tick, (settings.get().importMinutes || 5) * MINUTE);
  timer.unref?.();
}

function tick() {
  schedule();
  run().catch(() => {});
}

// Imports now, then every few minutes. `onChange` is called when to-dos are added.
function start(onChange) {
  changed = onChange;
  tick();
}

// Each importing tracker's last import, for Settings → Tickets: { [id]: {
// at, added, error } }.
const status = () => Object.fromEntries(Object.entries(imported).map(([id, r]) => [id, { at: r.at, added: r.added, error: r.error }]));

// A tracker was removed: what it imported is forgotten.
function forget(trackerId) {
  if (!imported[trackerId]) return;
  delete imported[trackerId];
  save();
}

module.exports = { run, start, schedule, status, forget, hidden, useTrackers };
