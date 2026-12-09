'use strict';

const os = require('os');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const { isSessionId } = require('./session-id');

// Groups of sessions, each with a name and a colour. A session joins a group
// by its tickets, then by its folder. A group can list trackers and key
// prefixes, and a session with a ticket from one is in that group, whatever
// its folder: its first ticket that matches decides, by a prefix before a
// tracker. Otherwise it's in the group with a folder that holds it, the
// nearest one if several do. A session put in a group (or in none) by hand
// stays there, kept by its session ID, so it's still there when it's
// resumed. A to-do put in one by hand passes that on to the session it starts.

// Named, not free colours: each is tuned for light and dark, and kept apart
// from the status colours, in the page's stylesheet.
const COLORS = ['rose', 'orange', 'olive', 'teal', 'indigo', 'plum', 'brown', 'slate'];
const MAX_GROUPS = 20;
const MAX_FOLDERS = 50;
const MAX_TRACKERS = 20;
const MAX_PREFIXES = 50;
const MAX_PLACED = 2000;
const NAME_MAX = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACKER_ID = /^[0-9a-f-]{36}$/i;
const CASELESS = process.platform === 'win32' || process.platform === 'darwin';

const key = (p) => (CASELESS ? p.toLowerCase() : p);

// A full path, with ~ for the home folder. Nothing has to be there yet.
function cleanFolder(p) {
  if (typeof p !== 'string' || p.length > 1000) return null;
  const t = p.trim().replace(/^~(?=$|[\\/])/, os.homedir());
  return t && path.isAbsolute(t) ? path.resolve(t) : null;
}

// A Jira or Linear key prefix, upper case, as OPS (typed as ops or OPS- too),
// or a GitHub repository, lower case, as owner/repo or its address.
function cleanPrefix(p) {
  if (typeof p !== 'string' || p.length > 200) return null;
  const t = p.trim().replace(/^(?:https?:\/\/)?github\.com\//i, '').replace(/[-/]+$/, '');
  if (/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(t)) return t.toUpperCase();
  const m = t.match(/^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}

// A group as given, cleaned, or a reason it can't be saved.
function cleanGroup(g) {
  if (!g || typeof g !== 'object') return { error: 'Not a group.' };
  const name = typeof g.name === 'string' ? g.name.replace(/\s+/g, ' ').trim() : '';
  if (!name) return { error: 'A group needs a name.' };
  if (name.length > NAME_MAX) return { error: `Keep group names to ${NAME_MAX} characters.` };
  if (!COLORS.includes(g.color)) return { error: `Not one of the group colours: ${g.color}` };
  const given = Array.isArray(g.folders) ? g.folders : [];
  if (given.length > MAX_FOLDERS) return { error: `A group can have up to ${MAX_FOLDERS} folders.` };
  const folders = [];
  for (const f of given) {
    const clean = cleanFolder(f);
    if (!clean) return { error: `"${f}" isn't a full path. Start it with a drive or /, or ~ for your home folder.` };
    if (!folders.some((x) => key(x) === key(clean))) folders.push(clean);
  }
  // The tickets that put a session here: every one in a tracker, by the
  // tracker's ID, and those with a key prefix or in a GitHub repository.
  const trackers = Array.isArray(g.trackers) ? g.trackers : [];
  if (trackers.length > MAX_TRACKERS || trackers.some((t) => typeof t !== 'string' || !TRACKER_ID.test(t))) return { error: 'Not a tracker.' };
  const givenPrefixes = Array.isArray(g.prefixes) ? g.prefixes : [];
  if (givenPrefixes.length > MAX_PREFIXES) return { error: `A group can have up to ${MAX_PREFIXES} key prefixes.` };
  const prefixes = [];
  for (const p of givenPrefixes) {
    const clean = cleanPrefix(p);
    if (!clean) return { error: `"${p}" isn't a key prefix or a repository. Give a prefix such as OPS, or owner/repo for GitHub.` };
    if (!prefixes.includes(clean)) prefixes.push(clean);
  }
  const id = typeof g.id === 'string' && UUID.test(g.id) ? g.id : crypto.randomUUID();
  return { group: { id, name, color: g.color, folders, trackers: [...new Set(trackers)], prefixes } };
}

function load() {
  const saved = store.read('groups', null);
  const groups = [];
  for (const g of Array.isArray(saved?.groups) ? saved.groups : []) {
    const { group } = cleanGroup(g);
    if (group && groups.length < MAX_GROUPS && !groups.some((x) => x.id === group.id)) groups.push(group);
  }
  const placed = new Map();
  for (const [id, p] of Object.entries(saved?.placed || {})) {
    if (!isSessionId(id) || !p || typeof p !== 'object') continue;
    if (p.group !== null && !groups.some((g) => g.id === p.group)) continue;
    placed.set(id, { group: p.group, at: Number(p.at) || 0 });
  }
  return { groups, placed };
}

let state = load();

function save(next) {
  const placed = [...next.placed].sort((a, b) => b[1].at - a[1].at).slice(0, MAX_PLACED);
  try {
    store.write('groups', { groups: next.groups, placed: Object.fromEntries(placed) });
  } catch (err) {
    return { ok: false, error: `Couldn't save the groups: ${err.message}` };
  }
  state = { groups: next.groups, placed: new Map(placed) };
  return { ok: true, groups: state.groups };
}

const list = () => state.groups;

// Replaces every group, as the Settings editor saves them. A session put by
// hand into a group that's gone goes back to following its folder.
function setGroups(given) {
  if (!Array.isArray(given)) return { ok: false, error: 'Expected a list of groups.' };
  if (given.length > MAX_GROUPS) return { ok: false, error: `Up to ${MAX_GROUPS} groups.` };
  const groups = [];
  for (const g of given) {
    const { group, error } = cleanGroup(g);
    if (error) return { ok: false, error };
    if (groups.some((x) => x.id === group.id)) return { ok: false, error: 'Two groups have the same ID.' };
    if (groups.some((x) => x.name.toLowerCase() === group.name.toLowerCase())) return { ok: false, error: `There's already a group called ${group.name}.` };
    groups.push(group);
  }
  const placed = new Map([...state.placed].filter(([, p]) => p.group === null || groups.some((g) => g.id === p.group)));
  return save({ groups, placed });
}

// Puts a session or to-do in a group by hand (`group` is its ID), in none
// (null), or back to following its folder ('auto').
function place(id, group) {
  if (!isSessionId(id)) return { ok: false, error: 'Not a session.' };
  if (group !== null && group !== 'auto' && !state.groups.some((g) => g.id === group)) return { ok: false, error: 'That group no longer exists.' };
  const placed = new Map(state.placed);
  if (group === 'auto') placed.delete(id);
  else placed.set(id, { group, at: Date.now() });
  return save({ groups: state.groups, placed });
}

// A to-do's session starts in the group the to-do was put in by hand.
function carry(fromId, toId) {
  const p = state.placed.get(fromId);
  return p ? place(toId, p.group) : { ok: true };
}

// A tracker was removed: no group lists it any more.
function dropTracker(trackerId) {
  if (!state.groups.some((g) => g.trackers.includes(trackerId))) return { ok: true };
  return save({ groups: state.groups.map((g) => ({ ...g, trackers: g.trackers.filter((t) => t !== trackerId) })), placed: state.placed });
}

// The group a ticket's chip puts its session in, if any: the first with its
// key prefix or repository, else the first with its tracker.
function ticketGroup(chip) {
  if (typeof chip?.key !== 'string') return null;
  const keyed = chip.key.match(/^([A-Z][A-Z0-9_]*)-\d+$/);
  const repo = chip.key.match(/^([^\s#/]+\/[^\s#/]+)#\d+$/);
  const prefix = keyed ? keyed[1] : repo ? repo[1].toLowerCase() : null;
  return (prefix && state.groups.find((g) => g.prefixes.includes(prefix))) || state.groups.find((g) => g.trackers.includes(chip.tracker)) || null;
}

function inside(dir, folder) {
  const d = key(path.resolve(dir));
  const f = key(folder);
  return d === f || d.startsWith(f.endsWith(path.sep) ? f : f + path.sep);
}

// The group a session or to-do is in: { group: its ID or null, placed: true
// if it was put there by hand, byTicket: the key of the ticket that put it
// there, if one did }. `tickets` are its chips, as tickets.js gives them.
function groupOf({ id, cwd, tickets }) {
  const p = state.placed.get(id);
  if (p) return { group: p.group, placed: true };
  for (const chip of Array.isArray(tickets) ? tickets : []) {
    const g = ticketGroup(chip);
    if (g) return { group: g.id, placed: false, byTicket: chip.key };
  }
  let best = null;
  let bestLength = -1;
  if (typeof cwd === 'string' && path.isAbsolute(cwd)) {
    for (const g of state.groups) {
      for (const f of g.folders) {
        if (f.length > bestLength && inside(cwd, f)) {
          best = g.id;
          bestLength = f.length;
        }
      }
    }
  }
  return { group: best, placed: false };
}

module.exports = { list, setGroups, place, carry, dropTracker, groupOf, COLORS };
