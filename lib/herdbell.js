'use strict';

// Herdbell (https://github.com/tabherd/herdbell): what the apps that run
// coding agents say each of their threads is doing. Such an app, or a plugin
// inside one, is a bell. It writes a JSON status file for each thread to its
// own folder, status/<bell>/, in Herdbell's folder: $HERDBELL_HOME, or
// ~/.herdbell. The file gives the thread's state, which is exact, and how to
// steer it: a link that opens it, and commands that send it a prompt and
// cancel its turn.
//
// The files are read again for each snapshot, as Claude's registry is. A file
// that doesn't parse, whose format version or state isn't one this knows, or
// whose process isn't running, is skipped, as is one whose process started at
// another time than its `started` says: that PID has been given to another
// process since. Fields this doesn't know are ignored.
//
// The actions run only when asked, and only as the thread's file says at that
// moment, read again, while the process that wrote it runs. A link is opened
// only if it's a URL, never a file's path, and a command runs directly, never
// through a shell, with Catch up's prompt as one more argument. A closed
// thread is opened again through the last link its file gave: the bell's app
// registers the link's scheme, so it works whether or not the app is running.
//
// Herdbell Editor, a build of Zed that's a bell, keeps its threads in a
// threads.db in its own folder, as Zed does, so its cards get their prompts,
// replies, model and tools from there, read as Zed's are.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const zed = require('./zed');
const processes = require('./processes');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
// The versions of the format this reads.
const FORMATS = new Set([1]);
const STATES = new Set(['working', 'waiting', 'idle', 'cancelled']);
// A bell's name, as its folder has it.
const BELL_NAME = /^[a-z0-9-]+$/;
// A status file holds no prompts or replies, so it's small.
const MAX_BYTES = 64 * 1024;
const NO_SUBAGENTS = { running: [], finished: [], finishedTotal: 0 };
// Herdbell Editor: its bell's name, and its folders' names, written as Zed's
// are. It has no Flatpak.
const EDITOR = 'herdbell-editor';
const EDITOR_APP = { name: 'Herdbell Editor', lower: 'herdbell-editor' };
// Each of Tabherd's actions, and the file's action it takes.
const ACTIONS = { focus: 'open', 'catch-up': 'send', stop: 'cancel' };
// Schemes that aren't links, refused on every system: files and file shares,
// scripts and data, and those whose handlers open files or run what they're
// given, as Windows' have been used to run code. That's Windows' own ms- and
// vnd.ms- schemes, Office's among them, search, shell, Help (hcp), compiled
// help (its, mk), res, mhtml and jar. Each bell's app registers a scheme of
// its own, so there's no list of good ones to keep to instead.
const NOT_LINKS = new Set(['file', 'smb', 'nfs', 'afp', 'javascript', 'vbscript', 'data', 'blob', 'search-ms', 'search', 'shell', 'hcp', 'its', 'mk', 'res', 'mhtml', 'jar']);
const NOT_LINK_PREFIXES = ['ms-', 'vnd.ms-'];
// How far a process's start time may be from its file's `started`: ps gives
// it to the second, and a bell may write it to the second.
const START_SLACK_MS = 5000;
// How often the start times are read again.
const STARTS_REFRESH_MS = 10000;

// Herdbell's folder of status files, worked out each time, so a test can
// set HERDBELL_HOME.
function statusDir(env = process.env, home = os.homedir()) {
  return path.join(env.HERDBELL_HOME || path.join(home, '.herdbell'), 'status');
}

// Where Herdbell Editor keeps its data: Zed's folders, under its own name.
const editorDataDirs = (home = os.homedir(), env = process.env, platform = process.platform) => zed.dataDirs(home, env, platform, EDITOR_APP);
const editorDb = zed.threadsDb(zed.threadsFile(zed.dataDirOf(editorDataDirs())));

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

// ---- a status file ----------------------------------------------------------------

// A field that should be text, on one line, or null.
function text(v, max = 300) {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// The link a file's `open` gives, if it's one: a URL whose scheme has two or
// more letters, with an address after `//`, such as herdbell-editor://…
// Not a file's path, which C:\… would be as a URL with the scheme c, nor one
// of the schemes above, in any form. Needing `//` also turns away the forms
// their handlers are mostly given, such as search-ms:query=… What's handed on
// is the URL as Node writes it, which mustn't have spaces or quotes in it.
function link(v) {
  if (typeof v !== 'string' || v.length > 2048) return null;
  const scheme = v.match(/^([a-z][a-z0-9+.-]+):\/\//i)?.[1].toLowerCase();
  if (!scheme || NOT_LINKS.has(scheme) || NOT_LINK_PREFIXES.some((p) => scheme.startsWith(p))) return null;
  let url;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  return /[\s"'`<>\\^|{}]/.test(url.href) ? null : url.href;
}

// A command a file gives: its program, then its arguments, each text.
function command(v) {
  if (!Array.isArray(v) || !v.length || v.length > 100) return null;
  if (!v.every((a) => typeof a === 'string' && a.length <= 4096 && !a.includes('\0'))) return null;
  return v[0].trim() ? [...v] : null;
}

// A status file as it's kept here, or null to skip it: it doesn't parse, its
// format isn't one this knows, or it has no thread, process or state this
// knows. Only these fields are kept; any others are ignored, as are actions
// that aren't a link or a command.
function parse(json, bell) {
  let s;
  try {
    s = JSON.parse(json);
  } catch {
    return null;
  }
  if (!s || typeof s !== 'object' || !FORMATS.has(s.herdbell)) return null;
  const thread = typeof s.thread === 'string' && s.thread.length <= 200 ? s.thread : '';
  if (!thread || !Number.isInteger(s.pid) || s.pid <= 0 || !STATES.has(s.state)) return null;
  const actions = s.actions && typeof s.actions === 'object' ? s.actions : {};
  const waiting = s.state === 'waiting' && s.waiting && typeof s.waiting === 'object' ? s.waiting : null;
  const changed = typeof s.changed === 'string' ? Date.parse(s.changed) : NaN;
  const started = typeof s.started === 'string' ? Date.parse(s.started) : NaN;
  return {
    bell,
    thread,
    version: text(s.version, 100),
    agent: text(s.agent, 100),
    title: text(s.title),
    // The full path of the folder it works in.
    folder: typeof s.folder === 'string' && s.folder.length <= 4096 && path.isAbsolute(s.folder) ? s.folder : null,
    state: s.state,
    waiting: waiting && { tool: text(waiting.tool, 100), detail: text(waiting.detail) },
    error: text(s.error),
    changed: Number.isFinite(changed) ? changed : null,
    pid: s.pid,
    // When the process started, if the bell says.
    started: Number.isFinite(started) ? started : null,
    open: link(actions.open),
    send: command(actions.send),
    cancel: command(actions.cancel),
  };
}

function readStatus(file, bell) {
  try {
    if (fs.statSync(file).size > MAX_BYTES) return null;
    return parse(fs.readFileSync(file, 'utf8'), bell);
  } catch {
    return null;
  }
}

// When each of these processes started, as this system says: Map(pid -> ms,
// or null where it can't say). Read again every ten seconds, at once for a
// PID not asked about yet, and with `fresh`, before an action.
let starts = new Map();
let startsAt = 0;
let startsPending = null;

const readStarts = (pids) => processes.query(pids).then((info) => new Map(pids.map((pid) => [pid, info?.get(pid)?.startedAt ?? null])));

async function startTimes(pids, { fresh = false } = {}) {
  if (!pids.length) return new Map();
  if (fresh) return readStarts(pids);
  const known = pids.every((pid) => starts.has(pid));
  if (known && Date.now() - startsAt < STARTS_REFRESH_MS) return starts;
  if (!startsPending) {
    startsPending = readStarts(pids).then((found) => {
      starts = found;
      startsAt = Date.now();
      startsPending = null;
    });
  }
  if (!known) await startsPending;
  return starts;
}

// Whether a file's process started when its `started` says, give or take a
// few seconds. Where the file or this system doesn't say, its running is
// enough.
const startedThen = (s, at) => s.started === null || typeof at !== 'number' || Math.abs(at - s.started) <= START_SLACK_MS;

// Where each thread shown has its file, by its ID, for its actions.
let files = new Map();

// Every bell's threads whose files can be read and whose processes run, and
// started when their files say. A bell's name is its folder's. Of two files
// naming the same thread, the first is kept.
async function readStatuses(dir = statusDir(), { startTimes: times = startTimes } = {}) {
  let bells;
  try {
    bells = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && BELL_NAME.test(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    bells = [];
  }
  const running = [];
  for (const bell of bells) {
    let names;
    try {
      names = fs.readdirSync(path.join(dir, bell)).filter((n) => n.endsWith('.json')).sort();
    } catch {
      continue;
    }
    for (const name of names) {
      const file = path.join(dir, bell, name);
      const s = readStatus(file, bell);
      if (s && isRunning(s.pid)) running.push({ s, file });
    }
  }
  const started = await times([...new Set(running.filter(({ s }) => s.started !== null).map(({ s }) => s.pid))]);
  const found = [];
  const seen = new Set();
  for (const { s, file } of running) {
    if (seen.has(s.thread) || !startedThen(s, started.get(s.pid))) continue;
    seen.add(s.thread);
    found.push(s);
    files.set(s.thread, { file, bell: s.bell });
  }
  for (const id of files.keys()) if (!seen.has(id)) files.delete(id);
  return found;
}

// ---- cards --------------------------------------------------------------------------

// What a waiting thread waits for: the tool waiting for approval, with what
// it wants to do, or, with no tool, your answer to the question in `detail`.
function waitingFor(w) {
  if (w?.tool) return `Approval: ${[w.tool, w.detail].filter(Boolean).join(' ')}`;
  return w?.detail ? `Question: ${w.detail}` : 'Your answer';
}

// A thread's state as the dashboard shows it: Working; Needs you while it
// waits for an approval or an answer, and once a turn has failed, as other
// apps' failed turns do; otherwise Idle, after a cancelled turn too.
function stateOf(s) {
  if (s.state === 'working') return { status: 'busy', waitingFor: null, detail: null };
  if (s.state === 'waiting') return { status: 'waiting', waitingFor: waitingFor(s.waiting), detail: null };
  if (s.state === 'idle' && s.error) return { status: 'waiting', waitingFor: 'Its last turn failed', detail: s.error };
  return { status: 'idle', waitingFor: null, detail: null };
}

// When each thread was first seen, and when its state began as first seen,
// for a file whose `changed` can't be read.
const firstSeen = new Map();
const since = new Map();

// A thread's card. Herdbell Editor's are filled in from its threads.db:
// `meta` is the thread's row there, and `t` the thread.
function card(s, { meta, t, now }) {
  const st = stateOf(s);
  const key = `${st.status}:${st.waitingFor}`;
  if (since.get(s.thread)?.key !== key) since.set(s.thread, { key, at: now });
  if (!firstSeen.has(s.thread)) firstSeen.set(s.thread, now);
  const cwd = s.folder || meta?.cwd || t?.folder || null;
  const title = s.title || meta?.title || null;
  return {
    app: s.bell === EDITOR ? EDITOR : 'herdbell',
    id: s.thread,
    // The bell's process. Herdbell Editor runs every thread in its one.
    pid: s.pid,
    bell: s.bell,
    // The bell's version, shown as Claude Code's is.
    version: s.version,
    // The agent running it, such as zed or claude-code.
    agentName: s.agent,
    title,
    name: title || path.basename(cwd || '') || s.bell,
    cwd,
    kind: 'interactive',
    ...st,
    statusSince: s.changed ?? since.get(s.thread).at,
    startedAt: meta?.createdAt || firstSeen.get(s.thread),
    terminalTitle: null,
    model: t?.model || null,
    firstPrompt: t?.firstPrompt || null,
    lastPrompt: t?.lastPrompt || null,
    // The reply's time is when the thread was last saved.
    lastReply: t?.lastReply ? { ...t.lastReply, at: meta.updatedAt } : null,
    prompts: t?.prompts || 0,
    outputTokens: t?.outputTokens || 0,
    ticketRefs: t?.ticketRefs || [],
    tools: st.status === 'busy' ? t?.tools || [] : [],
    subagents: NO_SUBAGENTS,
    // Only the actions its file has.
    actions: [s.open && 'focus', s.send && 'catch-up', s.cancel && 'stop'].filter(Boolean),
    // For History's Resume once it's closed.
    link: s.open,
  };
}

// The cards for these threads. Herdbell Editor's threads.db is read only
// while it has a thread to show; without Node's SQLite, its cards have their
// state alone.
function cardsFrom(statuses, { editor = editorDb, now = Date.now() } = {}) {
  const metas = new Map(statuses.some((s) => s.bell === EDITOR) ? editor.list(now).map((m) => [m.id, m]) : []);
  const cards = statuses.map((s) => {
    const meta = s.bell === EDITOR ? metas.get(s.thread) : null;
    return card(s, { meta, t: meta ? editor.thread(meta.id, meta.updatedAt) : null, now });
  });
  const live = new Set(cards.map((c) => c.id));
  for (const id of since.keys()) if (!live.has(id)) since.delete(id);
  for (const id of firstSeen.keys()) if (!live.has(id)) firstSeen.delete(id);
  return cards;
}

async function snapshot({ dir = statusDir(), now = Date.now(), startTimes: times = startTimes } = {}) {
  return { agents: cardsFrom(await readStatuses(dir, { startTimes: times }), { now }) };
}

// Adds the bells' cards to the rest. Claude Code or Codex run by a bell, which
// names the thread by the agent's own session ID, has a card of its own
// already: that card takes the bell's state and actions instead, and is
// tagged with the bell.
function merge(agents, cards) {
  const byId = new Map(agents.map((a) => [a.id, a]));
  for (const c of cards) {
    const a = byId.get(c.id);
    if (!a) {
      agents.push(c);
      continue;
    }
    Object.assign(a, {
      bell: c.bell,
      bellVersion: c.version,
      editor: c.bell,
      entrypoint: c.bell,
      background: false,
      status: c.status,
      waitingFor: c.waitingFor,
      detail: c.detail,
      statusSince: c.statusSince,
      actions: c.actions,
      link: c.link,
    });
  }
  return agents;
}

// ---- actions ------------------------------------------------------------------------

// A bell as the dashboard's messages name it.
const bellLabel = (bell) => (bell === EDITOR ? EDITOR_APP.name : bell);

// Hands a link to the system, to open in the app that has its scheme. Never
// through a shell: on Windows, url.dll's handler takes it, and on macOS,
// `open -u` takes it only as a URL.
function openLink(value) {
  const url = link(value);
  if (!url) return Promise.resolve({ ok: false, error: "That link isn't a URL, so it wasn't opened." });
  const [cmd, args] = IS_WIN ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : IS_MAC ? ['open', ['-u', url]] : ['xdg-open', [url]];
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (err) => resolve({ ok: false, error: `Couldn't open its link: ${err.message}` }));
    child.on('spawn', () => {
      child.unref();
      resolve({ ok: true });
    });
  });
}

// Runs a command a file gives, directly: never through a shell, so nothing in
// the file or the prompt is read as shell syntax.
function runCommand([program, ...args], label) {
  return new Promise((resolve) => {
    execFile(program, args, { windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve({ ok: true });
      const why = String(stderr || '').trim().split(/\r?\n/).pop() || err.message;
      resolve({ ok: false, error: `${label}'s command failed: ${why.slice(0, 300)}` });
    });
  });
}

// Runs one of a card's actions as its thread's file says now, read again: Go
// to window opens its link, Catch up runs its send command with `prompt` as
// one more argument, and Stop runs its cancel command. Only an action the
// file has, and only while the process that wrote it runs, started when the
// file says, which is read afresh.
async function act(agent, name, { prompt, open = openLink, run = runCommand, startTimes: times = startTimes } = {}) {
  const key = ACTIONS[name];
  if (!key) return { ok: false, error: "That can't be done here." };
  const where = files.get(agent.id);
  const s = where && readStatus(where.file, where.bell);
  const gone = { ok: false, error: 'That session is no longer running.' };
  if (!s || s.thread !== agent.id || !isRunning(s.pid)) return gone;
  if (s.started !== null && !startedThen(s, (await times([s.pid], { fresh: true })).get(s.pid))) return gone;
  if (!s[key]) return { ok: false, error: "That can't be done here." };
  const label = bellLabel(s.bell);
  if (key === 'open') {
    // The bell brings the thread's window forward, as its link says it does.
    const opened = await open(s.open);
    return opened.ok ? { ok: true, raised: true, window: label } : opened;
  }
  if (key === 'send') {
    if (s.state === 'waiting') return { ok: false, error: "It's waiting for your approval or answer. Use Go to window and answer it first." };
    if (typeof prompt !== 'string' || !prompt) return { ok: false, error: "That can't be done here." };
    return run([...s.send, prompt], label);
  }
  return run(s.cancel, label);
}

// Opens a closed thread again, for History's Resume, through the last link
// its file gave. The bell's app registers the link's scheme, so the system
// starts the app if it isn't running.
function reopen(past, { open = openLink } = {}) {
  if (!link(past.link)) return Promise.resolve({ ok: false, error: 'It has no link to open it again with.' });
  return open(past.link);
}

// Herdbell Editor's threads changed since `floor`, for the history, as
// threadsDb's history() gives them.
const historyThreads = (floor, skip) => editorDb.history(floor, skip);

module.exports = {
  snapshot,
  readStatuses,
  cardsFrom,
  merge,
  act,
  reopen,
  parse,
  link,
  statusDir,
  editorDataDirs,
  historyThreads,
  EDITOR,
};
