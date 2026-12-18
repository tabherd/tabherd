'use strict';

const crypto = require('crypto');
const store = require('./store');
const { itemsIn } = require('./ticket-refs');

// To-dos: a title and notes, then a folder, then a Claude session started
// there with --session-id, so the server knows which session it became, or a
// Codex session, linked once it's seen starting there. Saved as todos.json.
const MAX_TODOS = 200;
const MAX_TITLE = 200;
const MAX_NOTES = 20000;
const MAX_TICKETS = 10;
// The longest first prompt a to-do's session is given. Quoted for PowerShell,
// which can double it, then encoded as Windows Terminal is given it, which
// takes 8/3 as many characters, it stays inside a Windows command line's
// 32,767.
const MAX_PROMPT = 5000;
// How long a started to-do waits for its session before offering Start again.
const START_WAIT_MS = 60 * 1000;
// A to-do whose session closed is kept this long, hidden, in case the session
// is resumed and the to-do comes back with it.
const KEEP_CLOSED_MS = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A priority set by hand, most pressing first, as trackers.js has them.
const PRIORITIES = ['urgent', 'high', 'normal', 'low'];

let todos = load();

function load() {
  const saved = store.read('todos', null);
  const list = Array.isArray(saved?.todos) ? saved.todos : [];
  return list.filter((t) => t && UUID.test(t.id) && typeof t.title === 'string' && typeof t.notes === 'string');
}

// Writes first and only then keeps the change, so a failed write changes nothing.
function commit(next) {
  try {
    store.write('todos', { todos: next });
  } catch (err) {
    return { ok: false, error: `Couldn't save the to-dos: ${err.message}` };
  }
  todos = next;
  return { ok: true };
}

function cleanText(body) {
  const title = typeof body?.title === 'string' ? body.title.replace(/\s+/g, ' ').trim() : '';
  const notes = typeof body?.notes === 'string' ? body.notes.replace(/\r\n?/g, '\n').trimEnd() : '';
  if (!title) return { error: 'A to-do needs a title.' };
  if (title.length > MAX_TITLE) return { error: `Keep the title under ${MAX_TITLE} characters.` };
  if (notes.length > MAX_NOTES) return { error: `Keep the notes under ${MAX_NOTES.toLocaleString('en')} characters.` };
  // The app it starts in: Claude in a terminal or in VS Code, Codex, Copilot,
  // OpenCode, Cursor, Antigravity, or (null) the one Settings names.
  const app = ['claude', 'claude-vscode', 'codex', 'copilot', 'opencode', 'cursor', 'antigravity'].includes(body?.app) ? body.app : null;
  // Its priority, set by hand, ahead of its tickets'; null leaves it to
  // them. Left as it was if not given.
  const priority = body?.priority === undefined ? {} : { priority: PRIORITIES.includes(body.priority) ? body.priority : null };
  // Its tickets, as keys or links, which its session starts with. Left as
  // they were if not given.
  if (typeof body?.tickets !== 'string') return { title, notes, app, ...priority };
  const ticketRefs = itemsIn(body.tickets.slice(0, 2000));
  if (ticketRefs.length > MAX_TICKETS) return { error: 'Give at most 10 tickets.' };
  return { title, notes, app, ...priority, ticketRefs };
}

const find = (id) => todos.find((t) => t.id === id) || null;

// Changes one to-do and saves.
function change(id, fields) {
  return commit(todos.map((t) => (t.id === id ? { ...t, ...fields } : t)));
}

// `imported` is only ever given by the server, for a to-do imported from a
// tracker: { cwd, ticketRefs }, its folder and its ticket.
function create(body, imported = null) {
  const text = cleanText(body);
  if (text.error) return { ok: false, error: text.error };
  if (todos.length >= MAX_TODOS) return { ok: false, error: `There are already ${MAX_TODOS} to-dos.` };
  const now = Date.now();
  const todo = {
    id: crypto.randomUUID(),
    ...text,
    ...(imported ? { ticketRefs: imported.ticketRefs } : {}),
    createdAt: now,
    updatedAt: now,
    cwd: imported?.cwd || null,
    sessionId: null,
    startedAt: null,
    // Whether its session has been seen running. A Codex session's window,
    // and so its process, may not be known.
    seen: false,
    // The session's process once it's been seen, which keeps the link if the
    // session ID changes, as /clear does.
    pid: null,
    agentStartedAt: null,
    // How many prompts the session has had, so a session closed unused can
    // give its to-do back.
    prompts: 0,
    closedAt: null,
  };
  const result = commit([...todos, todo]);
  return result.ok ? { ok: true, todo } : result;
}

function edit(id, body) {
  const text = cleanText(body);
  if (text.error) return { ok: false, error: text.error };
  return change(id, { ...text, updatedAt: Date.now() });
}

const remove = (id) => commit(todos.filter((t) => t.id !== id));
const setFolder = (id, cwd) => change(id, { cwd });
const started = (id, sessionId) => change(id, { sessionId, startedAt: Date.now() });
// A Codex to-do's session, once it's seen starting.
const linked = (id, sessionId) => change(id, { sessionId });
// Whether a to-do has this session.
const hasSession = (sessionId) => todos.some((t) => t.sessionId === sessionId);
// Seen running, in to-dos saved before `seen` was kept too.
const wasSeen = (t) => Boolean(t.seen || t.pid);

// Linked to a session that's running now.
function isLive(id) {
  const t = find(id);
  return Boolean(t && wasSeen(t) && !t.closedAt);
}

// Called with each snapshot. Links a started to-do to its session and puts the
// to-do on that session's card. Once the session closes, the to-do is hidden,
// unless the session closed before it was asked anything. Claude keeps no
// conversation for that, so there's nothing to resume, and the to-do goes back
// to its own card to be started again.
function observe(agents, now) {
  let changed = false;
  const next = [];
  for (const t of todos) {
    if (t.closedAt && now - t.closedAt > KEEP_CLOSED_MS) {
      changed = true;
      continue;
    }
    const a = t.sessionId
      ? agents.find((x) => x.id === t.sessionId || (t.pid && x.pid === t.pid && x.startedAt === t.agentStartedAt))
      : null;
    if (a) {
      a.todo = { id: t.id, title: t.title, notes: t.notes, createdAt: t.createdAt, ticketRefs: t.ticketRefs || [], priority: t.priority || null };
      const prompts = a.prompts || 0;
      if (!t.seen || t.pid !== a.pid || t.agentStartedAt !== a.startedAt || t.sessionId !== a.id || t.closedAt || t.prompts !== prompts) {
        next.push({ ...t, seen: true, pid: a.pid, agentStartedAt: a.startedAt, sessionId: a.id, prompts, closedAt: null });
        changed = true;
        continue;
      }
    } else if (wasSeen(t) && !t.closedAt) {
      const unused = { ...t, sessionId: null, startedAt: null, seen: false, pid: null, agentStartedAt: null, prompts: 0 };
      next.push(t.prompts ? { ...t, closedAt: now } : unused);
      changed = true;
      continue;
    }
    next.push(t);
  }
  if (changed) commit(next);
}

// The to-dos that get their own cards: those not started yet, or started but
// not yet seen as a session.
function pending(now) {
  return todos
    .filter((t) => !wasSeen(t))
    .map((t) => ({
      id: t.id,
      title: t.title,
      notes: t.notes,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      cwd: t.cwd,
      app: t.app || null,
      priority: t.priority || null,
      ticketRefs: t.ticketRefs || [],
      startedAt: t.startedAt,
      starting: Boolean(t.startedAt && now - t.startedAt < START_WAIT_MS),
    }));
}

// Every to-do's tickets, started or not: [{ cwd, ticketRefs }].
const ticketed = () => todos.filter((t) => t.ticketRefs?.length).map((t) => ({ cwd: t.cwd, ticketRefs: t.ticketRefs }));

// What a to-do's new session is asked first: its title, notes and tickets,
// each ticket with its link once it's been looked up (`chips`). The tab's
// command carries it, which Windows Terminal is given encoded, so the notes
// are cut to keep it well inside a Windows command line; the title and
// tickets never are. One word could be read as one of the app's commands,
// such as `claude doctor`, and a leading - as an option, so those are
// labelled as a to-do.
function promptFor(todo, chips = []) {
  const tickets = chips.length ? chips.map((c) => [c.key, c.url].filter(Boolean).join(' ')) : (todo.ticketRefs || []).map((r) => r.key);
  const tail = tickets.length ? `${tickets.length > 1 ? 'Tickets' : 'Ticket'}: ${tickets.join(', ')}` : '';
  const room = MAX_PROMPT - todo.title.length - tail.length - 4;
  const notes = todo.notes.length > room ? `${todo.notes.slice(0, Math.max(0, room - 1))}…` : todo.notes;
  const text = [todo.title, notes, tail].filter(Boolean).join('\n\n');
  return /\s/.test(text) && !text.startsWith('-') ? text : `To-do: ${text}`;
}

module.exports = { find, create, edit, remove, setFolder, started, linked, hasSession, isLive, observe, pending, ticketed, promptFor, MAX_PROMPT };
