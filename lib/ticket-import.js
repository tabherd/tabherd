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
  const fresh = listed.tickets.filter((x) => !seen.has(x.key)).reverse();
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

// Called once to-dos are added, to show them.
let changed = () => {};
// Imports run one after another, never two at once.
let chain = Promise.resolve();

// Imports from every tracker whose Import is on, or only the one with ID
// `only`. Answers how many to-dos were added.
function run(only = null) {
  const next = chain.then(async () => {
    let added = 0;
    for (const t of trackerList().filter((x) => x.import && (!only || x.id === only))) added += await importFrom(t);
    if (added) changed();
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

module.exports = { run, start, schedule, status, forget, useTrackers };
