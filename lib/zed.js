'use strict';

// Zed's own agent, in its Agent Panel, as cards like Claude's. Zed keeps each
// thread in threads.db in its data folder: SQLite, with the thread itself as
// zstd-compressed JSON. It saves a prompt as it's sent, and a reply only once
// that round's tools have finished, and never saves what a thread is doing,
// so its state is pieced together:
//
// - From the thread: still going if its last message is a prompt, or a reply
//   whose tools all finished, as the next request has gone; done if it's a
//   reply with no tools, or one whose tools were cancelled.
// - From Zed.log, which says straight away when each prompt is sent and each
//   turn cancelled, naming the thread, and when a turn fails, not naming it.
// - On macOS, from Zed's requests to keep the computer awake, named "Agent
//   thread in progress": one held for each thread that's running, and let go
//   while it waits for approval. A thread still going while no request is
//   held is waiting for you. pmset lists them.
//
// Reading threads.db needs Node's node:sqlite and zlib's zstd, in Node 22.15
// or later; without them there are no Zed cards.
//
// A thread has a card while Zed runs, once it's been prompted or changed since
// Zed started, until it's been idle for six hours, as Copilot's VS Code
// sessions do. Zed runs every thread in one process, so Go to window goes to
// the thread's folder through Zed's own command, and that's all it can do.
//
// Claude Code and Codex can run inside Zed too. hostOf says which processes
// Zed started, so their cards can say so.

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFile } = require('child_process');
const refs = require('./ticket-refs');
const { clip } = require('./transcript');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const RECENT_MS = 6 * 60 * 60 * 1000;
const PROCESSES_REFRESH_MS = 3000;
const THREADS_REFRESH_MS = 2000;
// Windows' whole process table, for what Zed started, is slower to read.
const PARENTS_REFRESH_MS = 15000;
// A thread changed this soon before Zed was seen to start is still this run's:
// the two clocks are read separately.
const START_SLACK_MS = 5000;
const NO_SUBAGENTS = { running: [], finished: [], finishedTotal: 0 };
const KEEP_AWAKE = 'Agent thread in progress';
// What Zed puts in a tool's result when its turn is cancelled.
const CANCELED = 'Tool canceled by user';
const LOG_LINE = /^(\S+) .*?(Received prompt request for session|Cancelling on session): (\S+)\s*$/;
// A turn that failed, which Zed logs without saying which thread's.
const FAILED_LINE = /^(\S+) .*?Turn execution failed/;

// Zed's name, as its folders have it: on macOS and Windows, on Linux, and
// as its Flatpak's app ID. An app built from Zed, such as Herdbell Editor,
// has folders of the same shape under its own name.
const ZED = { name: 'Zed', lower: 'zed', flatpak: 'dev.zed.Zed' };

// Where Zed keeps its data and its log, or such an app its own. Every
// release channel shares them.
function dataDirs(home = os.homedir(), env = process.env, platform = process.platform, app = ZED) {
  if (platform === 'darwin') return [path.join(home, 'Library', 'Application Support', app.name)];
  if (platform === 'win32') return [path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), app.name)];
  const flatpak = app.flatpak ? [path.join(home, '.var', 'app', app.flatpak, 'data', app.lower)] : [];
  return [path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), app.lower), ...flatpak];
}

// The first of these data folders with a threads.db, else the first.
const dataDirOf = (dirs) => dirs.find((dir) => fs.existsSync(path.join(dir, 'threads', 'threads.db'))) || dirs[0];
const threadsFile = (dir) => path.join(dir, 'threads', 'threads.db');

function logsDir(dataDir, home = os.homedir(), platform = process.platform) {
  return platform === 'darwin' ? path.join(home, 'Library', 'Logs', 'Zed') : path.join(dataDir, 'logs');
}

// Zed's settings, for whether it's been told not to keep the computer awake.
function settingsFile(home = os.homedir(), env = process.env, platform = process.platform) {
  if (platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Zed', 'settings.json');
  return path.join(home, '.config', 'zed', 'settings.json');
}

const DATA_DIR = dataDirOf(dataDirs());
const THREADS_DB = threadsFile(DATA_DIR);
const LOG_FILE = path.join(logsDir(DATA_DIR), 'Zed.log');

let sqlite;
// Node's SQLite and zstd, if this Node has them.
function canRead() {
  if (sqlite === undefined) {
    try {
      sqlite = typeof zlib.zstdDecompressSync === 'function' ? require('node:sqlite') : null;
    } catch {
      sqlite = null;
    }
  }
  return Boolean(sqlite);
}

function openDb(file) {
  if (!canRead() || !fs.existsSync(file)) return null;
  try {
    return new sqlite.DatabaseSync(file, { readOnly: true });
  } catch {
    return null;
  }
}

// ---- a thread --------------------------------------------------------------------

// The JSON a thread is saved as.
function decode(dataType, data) {
  const buf = Buffer.from(data || []);
  return JSON.parse((dataType === 'zstd' ? zlib.zstdDecompressSync(buf) : buf).toString('utf8'));
}

// What a tool call is about, from its input: Zed's own description of an
// edit, else its command, file, search or address.
function describe(input) {
  const a = input && typeof input === 'object' ? input : {};
  const t = String(a.display_description || a.command || a.path || a.regex || a.glob || a.query || a.url || a.path_or_url || a.source_path || '')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 160 ? `${t.slice(0, 159)}…` : t;
}

// One case of one of Zed's enums, saved as { Case: value } or "Case".
const variant = (v) => (typeof v === 'string' ? [v, null] : v && typeof v === 'object' ? Object.entries(v)[0] || [null, null] : [null, null]);

// A thread's prompts, replies and tools, whether it's still going, and the
// tickets its prompts and replies name. Threads saved before Zed's agent was
// rebuilt, with no version, are read as far as their text goes.
function readThread(json) {
  const t = { prompts: 0, firstPrompt: null, lastPrompt: null, lastReply: null, tools: [], going: false, ticketRefs: [] };
  let last = null;
  for (const m of Array.isArray(json?.messages) ? json.messages : []) {
    const [kind, body] = m?.role ? [m.role === 'user' ? 'User' : 'Agent', { content: (m.segments || []).map((s) => ({ Text: s.text })) }] : variant(m);
    if (kind === 'User') {
      const prompt = (body?.content || [])
        .map((c) => variant(c))
        .filter(([k, v]) => k === 'Text' && typeof v === 'string')
        .map(([, v]) => v)
        .join('\n')
        .trim();
      if (!prompt) continue;
      t.prompts++;
      t.lastPrompt = { text: clip(prompt), at: null };
      t.firstPrompt = t.firstPrompt || t.lastPrompt;
      t.ticketRefs.push(...refs.find(prompt, 'prompt'));
      t.tools = [];
      last = 'prompt';
    } else if (kind === 'Agent') {
      const uses = [];
      for (const [k, v] of (body?.content || []).map((c) => variant(c))) {
        if (k === 'Text' && typeof v === 'string' && v.trim()) {
          t.lastReply = { text: clip(v.trim()), at: null };
          t.ticketRefs.push(...refs.find(v, 'reply'));
        } else if (k === 'ToolUse' && v) uses.push(v);
      }
      const results = body?.tool_results && typeof body.tool_results === 'object' ? body.tool_results : {};
      t.tools = uses.map((u) => ({ name: u.name || 'Tool', detail: describe(u.input), at: null }));
      if (!uses.length) last = 'reply';
      else if (uses.some((u) => JSON.stringify(results[u.id]?.content ?? '').includes(CANCELED))) last = 'cancelled';
      else last = uses.every((u) => results[u.id]) ? 'tools' : 'reply';
    }
  }
  t.going = last === 'prompt' || last === 'tools';
  const model = json?.model;
  t.model = typeof model?.model === 'string' ? model.model : null;
  t.outputTokens = Number(json?.cumulative_token_usage?.output_tokens) || 0;
  t.folder = json?.initial_project_snapshot?.worktree_snapshots?.[0]?.worktree_path || null;
  return t;
}

// The first folder a thread was made in, from threads.db's sorted list and
// the order they were given in.
function firstFolder(paths, order) {
  if (!paths) return null;
  const list = String(paths).split('\n');
  const at = String(order || '')
    .split(',')
    .map(Number);
  const i = at.length === list.length ? at.indexOf(0) : -1;
  return list[i >= 0 ? i : 0] || null;
}

const when = (t) => (t ? Date.parse(t) || null : null);

// Every thread's title, folder and times, without the threads themselves:
// [{ id, title, cwd, updatedAt, createdAt, parentId }]. Columns were added as
// Zed went, so those it doesn't have yet are left out.
function readThreads(db) {
  const has = new Set(db.prepare('pragma table_info(threads)').all().map((c) => c.name));
  const col = (name) => (has.has(name) ? name : `null as ${name}`);
  const rows = db.prepare(`select id, summary, updated_at, ${col('created_at')}, ${col('parent_id')}, ${col('folder_paths')}, ${col('folder_paths_order')} from threads`).all();
  return rows.map((r) => ({
    id: String(r.id),
    title: r.summary || null,
    cwd: firstFolder(r.folder_paths, r.folder_paths_order),
    updatedAt: when(r.updated_at),
    createdAt: when(r.created_at) || when(r.updated_at),
    parentId: r.parent_id || null,
  }));
}

// A threads.db: Zed's, or that of an app built from Zed, such as Herdbell
// Editor, which keeps its threads the same way.
//
// - list(now): every thread's title, folder and times, read again at most
//   every two seconds.
// - thread(id, updatedAt): a thread, read again only once it's changed.
// - history(floor, skip): threads changed since `floor`, with their prompts
//   and replies, for the history: [{ id, mtime, meta, thread }], where mtime
//   is when it last changed. Threads `skip(id, mtime)` says no to aren't read.
function threadsDb(file) {
  const cache = new Map();
  let metas = [];
  let listedAt = 0;

  function thread(id, updatedAt) {
    const cached = cache.get(id);
    if (cached && cached.updatedAt === updatedAt) return cached.t;
    const db = openDb(file);
    if (!db) return cached?.t || null;
    let t;
    try {
      const row = db.prepare('select data_type, data from threads where id = ?').get(id);
      t = row ? readThread(decode(row.data_type, row.data)) : null;
    } catch {
      t = cached?.t || null;
    } finally {
      db.close();
    }
    if (t) cache.set(id, { updatedAt, t });
    return t;
  }

  function list(now = Date.now()) {
    if (now - listedAt < THREADS_REFRESH_MS) return metas;
    listedAt = now;
    const db = openDb(file);
    if (!db) return metas;
    try {
      metas = readThreads(db);
    } catch {
      // The app was writing; the last read stands.
    } finally {
      db.close();
    }
    return metas;
  }

  function history(floor, skip = () => false) {
    const db = openDb(file);
    if (!db) return [];
    let all;
    try {
      all = readThreads(db);
    } catch {
      return [];
    } finally {
      db.close();
    }
    const found = [];
    for (const meta of all) {
      if (meta.parentId || !meta.updatedAt || meta.updatedAt < floor || skip(meta.id, meta.updatedAt)) continue;
      const t = thread(meta.id, meta.updatedAt);
      if (!t) continue;
      found.push({ id: meta.id, mtime: meta.updatedAt, meta: { ...meta, cwd: meta.cwd || t.folder }, thread: t });
    }
    return found;
  }

  return { file, list, thread, history };
}

const zedDb = threadsDb(THREADS_DB);

// ---- Zed.log ----------------------------------------------------------------------

// When each thread was last prompted and last cancelled, from Zed.log and the
// one before it, read on from where the last read stopped. Under '' is when a
// turn last failed.
const logged = new Map();
const logRead = { file: null, offset: 0, carry: '' };

function noteLogLines(text, into = logged) {
  for (const line of text.split(/\r?\n/)) {
    const failed = line.match(FAILED_LINE);
    if (failed && Number.isFinite(Date.parse(failed[1]))) {
      into.set('', { failedAt: Math.max(into.get('')?.failedAt || 0, Date.parse(failed[1])) });
      continue;
    }
    const m = line.match(LOG_LINE);
    if (!m) continue;
    const at = Date.parse(m[1]);
    if (!Number.isFinite(at)) continue;
    const seen = into.get(m[3]) || { promptAt: 0, cancelAt: 0 };
    if (m[2].startsWith('Received')) seen.promptAt = Math.max(seen.promptAt, at);
    else seen.cancelAt = Math.max(seen.cancelAt, at);
    into.set(m[3], seen);
  }
}

function readLog(file = LOG_FILE) {
  let size;
  try {
    size = fs.statSync(file).size;
  } catch {
    return;
  }
  // The first read, or Zed has started a new log: the old one too.
  if (logRead.file !== file || size < logRead.offset) {
    if (logRead.file !== file) {
      try {
        noteLogLines(fs.readFileSync(`${file}.old`, 'utf8'));
      } catch {}
    }
    Object.assign(logRead, { file, offset: 0, carry: '' });
  }
  if (size === logRead.offset) return;
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(size - logRead.offset);
    fs.readSync(fd, buf, 0, buf.length, logRead.offset);
    fs.closeSync(fd);
    logRead.offset = size;
    const text = logRead.carry + buf.toString('utf8');
    const end = text.lastIndexOf('\n');
    logRead.carry = end < 0 ? text : text.slice(end + 1);
    noteLogLines(end < 0 ? '' : text.slice(0, end));
  } catch {}
}

// ---- Zed's processes ----------------------------------------------------------------

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve(err && !stdout ? null : String(stdout)));
  });
}

// How long ps says a process has run, [[dd-]hh:]mm:ss, in ms.
function elapsed(t) {
  const m = String(t).match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  return m ? (((Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1000 : null;
}

// Zed's main program in a command line, as `ps` gives it: Zed.app's (or Zed
// Preview.app's) Contents/MacOS/zed, or zed-editor on Linux. Not its crash
// handler, which is the same program again.
function zedProgram(args) {
  if (/\s--crash-handler(\s|$)/.test(args)) return null;
  const m = args.match(/^(.*?\/Contents\/MacOS\/zed|\S*\/zed-editor|zed-editor)(\s|$)/);
  return m ? m[1] : null;
}

// Zed's processes and every process's parent: { zeds: [{ pid, startedAt,
// memBytes, exe }], parents: Map(pid -> ppid) | null }. Windows gives its
// parents only when asked, as reading them all takes longer there.
async function findProcesses(withParents) {
  const zeds = [];
  let parents = null;
  if (IS_WIN) {
    const script =
      `Get-CimInstance Win32_Process -Filter "Name = 'Zed.exe'" | ForEach-Object { ` +
      `'{0}|{1}|{2}|{3}|{4}|{5}' -f $_.ProcessId, $_.ParentProcessId, $_.WorkingSetSize, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(), $_.ExecutablePath, $_.CommandLine }` +
      (withParents ? `; '--'; Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId | ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ParentProcessId }` : '');
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
    if (out === null) return null;
    const [mine, all] = out.split(/^--\s*$/m);
    const rows = [];
    for (const line of mine.split(/\r?\n/)) {
      const [pid, ppid, ws, start, exe, ...cmd] = line.trim().split('|');
      // bin\zed.exe is Zed's command, not Zed.
      if (!pid || !exe || /[\\/]bin[\\/]zed\.exe$/i.test(exe) || /--crash-handler/.test(cmd.join('|'))) continue;
      rows.push({ pid: Number(pid), ppid: Number(ppid), memBytes: Number(ws) || null, startedAt: Number(start) || null, exe });
    }
    const pids = new Set(rows.map((r) => r.pid));
    zeds.push(...rows.filter((r) => !pids.has(r.ppid)).map(({ ppid, ...z }) => z));
    if (all !== undefined) {
      parents = new Map();
      for (const line of all.split(/\r?\n/)) {
        const [pid, ppid] = line.trim().split('|').map(Number);
        if (pid) parents.set(pid, ppid);
      }
    }
  } else {
    const out = await run('ps', ['-A', '-o', 'pid=,ppid=,rss=,etime=,args=']);
    if (out === null) return null;
    const now = Date.now();
    parents = new Map();
    for (const line of out.split('\n')) {
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
      if (!m) continue;
      parents.set(Number(m[1]), Number(m[2]));
      const exe = zedProgram(m[5]);
      if (!exe) continue;
      const ran = elapsed(m[4]);
      zeds.push({ pid: Number(m[1]), ppid: Number(m[2]), memBytes: Number(m[3]) * 1024, startedAt: ran === null ? null : now - ran, exe });
    }
    const pids = new Set(zeds.map((z) => z.pid));
    for (let i = zeds.length - 1; i >= 0; i--) if (pids.has(zeds[i].ppid)) zeds.splice(i, 1);
    for (const z of zeds) delete z.ppid;
  }
  return { zeds, parents };
}

let zeds = [];
let parents = new Map();
let processesAt = 0;
let parentsAt = 0;
let processesPending = null;
// The processes asked about by hostOf, whose parents Windows is read for.
let wanted = new Set();

function refreshProcesses() {
  const now = Date.now();
  if (processesPending || now - processesAt < PROCESSES_REFRESH_MS) return;
  const withParents = !IS_WIN || ([...wanted].some((pid) => !parents.has(pid)) && now - parentsAt >= PARENTS_REFRESH_MS);
  processesPending = findProcesses(withParents).then((found) => {
    if (found) {
      zeds = found.zeds;
      if (found.parents) {
        parents = found.parents;
        parentsAt = Date.now();
      }
      processesAt = Date.now();
    }
    processesPending = null;
  });
}

// The Zed that started each of these processes, if one did: Map(pid -> Zed's
// pid). Claude Code runs under Zed's agent server, which runs under Zed.
function hostOf(pids, table = parents, zedPids = new Set(zeds.map((z) => z.pid))) {
  wanted = new Set(pids);
  const hosts = new Map();
  if (!zedPids.size) return hosts;
  for (const pid of pids) {
    const seen = new Set();
    for (let p = table.get(pid); p && !seen.has(p); p = table.get(p)) {
      if (zedPids.has(p)) {
        hosts.set(pid, p);
        break;
      }
      seen.add(p);
    }
  }
  return hosts;
}

// The Zed that's running, for the sessions it runs whose own process isn't
// known.
const mainPid = () => zeds[0]?.pid ?? null;

// Zed's command, beside Zed: Contents/MacOS/cli in its app on macOS,
// bin\zed.exe on Windows, and bin/zed beside libexec/zed-editor on Linux.
// Linux packages that put Zed elsewhere name its command zed or zeditor.
function cliOf(exe, pathList = process.env.PATH || '') {
  const dir = exe ? path.dirname(exe) : null;
  const beside = dir ? [path.join(dir, 'cli'), path.join(dir, 'bin', 'zed.exe'), path.join(dir, '..', 'bin', 'zed')] : [];
  const onPath = IS_WIN || IS_MAC ? [] : pathList.split(path.delimiter).filter(Boolean).flatMap((d) => [path.join(d, 'zed'), path.join(d, 'zeditor')]);
  return [...beside, ...onPath].find((f) => f !== exe && fs.existsSync(f)) || null;
}

// Brings up the window with this folder in it, through the command of the Zed
// that runs it.
async function focus(agent, { zedPid = agent.zedPid ?? agent.pid } = {}) {
  const z = zeds.find((p) => p.pid === zedPid) || zeds[0];
  const cli = cliOf(z?.exe);
  if (!cli) return { ok: false, error: "Couldn't find Zed's command to bring its window up." };
  if (!agent.cwd || !fs.existsSync(agent.cwd)) return { ok: false, error: 'This thread has no folder to go to in Zed.' };
  const out = await new Promise((resolve) => execFile(cli, [agent.cwd], { windowsHide: true, timeout: 15000 }, (err) => resolve(err)));
  return out ? { ok: false, error: `Zed's command failed: ${out.message}` } : { ok: true, window: 'Zed' };
}

// ---- staying awake ------------------------------------------------------------------

// How many threads each Zed is keeping the computer awake for, from pmset:
// Map(pid -> count). macOS only.
function readAssertions(text) {
  const counts = new Map();
  for (const line of String(text).split('\n')) {
    const m = line.match(/pid (\d+)\(([^)]*)\):.*named: "([^"]*)"/);
    if (m && m[3] === KEEP_AWAKE) counts.set(Number(m[1]), (counts.get(Number(m[1])) || 0) + 1);
  }
  return counts;
}

let awake = { counts: new Map(), at: 0 };
// Whether a Zed has been seen keeping the computer awake, so its holding none
// means something: pmset may not list them, or Zed may have been told not to.
let awakeSeen = false;
let awakePending = null;

function refreshAwake() {
  if (!IS_MAC || awakePending || Date.now() - awake.at < PROCESSES_REFRESH_MS) return;
  awakePending = run('pmset', ['-g', 'assertions']).then((out) => {
    if (out !== null) {
      awake = { counts: readAssertions(out), at: Date.now() };
      if ([...awake.counts.keys()].some((pid) => zeds.some((z) => z.pid === pid))) awakeSeen = true;
    }
    awakePending = null;
  });
}

// Zed's settings say not to keep the computer awake for its agent.
function awakeTurnedOff(file = settingsFile()) {
  try {
    return /"prevent_idle_sleep"\s*:\s*false/.test(fs.readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
}

// Which of the threads still going are waiting for you, given how many
// threads Zed is keeping the computer awake for, less those of Claude Code or
// Codex in Zed that are working. Only when it's certain: with none held, all
// are waiting; with as many as are going, none are; in between, it can't tell
// which, so none are said to be.
function waitingThreads(going, held, others = 0) {
  if (held === null) return new Set();
  const mine = Math.max(0, held - others);
  return mine === 0 ? new Set(going) : new Set();
}

// ---- cards --------------------------------------------------------------------------

// When each thread's state began, as first seen.
const since = new Map();

// Still going, as far as the thread and Zed.log say.
const isGoing = (meta, t, log) =>
  (t.going || (log?.promptAt || 0) > (meta.updatedAt || 0)) && !((log?.cancelAt || 0) > Math.max(log?.promptAt || 0, meta.updatedAt || 0));

function card(meta, t, { log, zed, waiting, failed, now }) {
  let status = isGoing(meta, t, log) ? 'busy' : 'idle';
  let waitingFor = null;
  if (status === 'busy' && failed === meta.id) {
    status = 'waiting';
    waitingFor = 'Its last turn failed';
  } else if (status === 'busy' && waiting.has(meta.id)) {
    status = 'waiting';
    waitingFor = 'Approval';
  }
  const key = `${status}:${waitingFor}`;
  if (since.get(meta.id)?.key !== key) since.set(meta.id, { key, at: now });
  const cwd = meta.cwd || t.folder;
  return {
    app: 'zed',
    id: meta.id,
    pid: zed?.pid ?? null,
    zedPid: zed?.pid ?? null,
    title: meta.title,
    name: meta.title || path.basename(cwd || '') || 'Zed',
    cwd,
    kind: 'interactive',
    status,
    waitingFor,
    statusSince: since.get(meta.id).at,
    startedAt: meta.createdAt,
    terminalTitle: null,
    model: t.model,
    firstPrompt: t.firstPrompt,
    // The prompt's time is when Zed logged it, and the reply's when the
    // thread was last saved.
    lastPrompt: t.lastPrompt ? { ...t.lastPrompt, at: log?.promptAt || null } : null,
    lastReply: t.lastReply ? { ...t.lastReply, at: meta.updatedAt } : null,
    prompts: t.prompts,
    outputTokens: t.outputTokens,
    ticketRefs: t.ticketRefs,
    tools: status === 'idle' ? [] : t.tools,
    subagents: NO_SUBAGENTS,
    actions: ['focus'],
  };
}

// The cards for these threads while these Zeds run: each thread prompted or
// changed since the first of them started, and idle for under six hours.
// `held` is how many threads Zed is keeping the computer awake for, or null
// if that can't be told.
function agentsFrom(metas, running, { read = zedDb.thread, logs = logged, held = null, others = 0, now = Date.now() } = {}) {
  if (!running.length) {
    since.clear();
    return [];
  }
  const started = Math.min(...running.map((z) => z.startedAt || now)) - START_SLACK_MS;
  const shown = [];
  for (const meta of metas) {
    if (meta.parentId) continue;
    const log = logs.get(meta.id);
    const active = Math.max(meta.updatedAt || 0, log?.promptAt || 0);
    if (active < started) continue;
    const t = read(meta.id, meta.updatedAt);
    if (!t || (!t.prompts && !log?.promptAt)) continue;
    if (now - active > RECENT_MS && !t.going) continue;
    shown.push({ meta, t, log });
  }
  const going = shown.filter(({ meta, t, log }) => isGoing(meta, t, log));
  // A failed turn is the thread's when it's the only one going, and failed
  // after it was last prompted or saved.
  const failedAt = logs.get('')?.failedAt || 0;
  const only = going.length === 1 ? going[0] : null;
  const failed = only && failedAt > Math.max(only.log?.promptAt || 0, only.meta.updatedAt || 0) ? only.meta.id : null;
  const waiting = waitingThreads(
    going.map(({ meta }) => meta.id),
    held,
    others,
  );
  const agents = shown.map(({ meta, t, log }) => card(meta, t, { log, zed: running[0], waiting, failed, now }));
  const live = new Set(agents.map((a) => a.id));
  for (const id of since.keys()) if (!live.has(id)) since.delete(id);
  return agents;
}

// Whether Zed has run on this computer, checked once a minute, so its
// processes aren't looked for where it never has.
let installedAt = 0;
let installed = false;
function zedInstalled(now) {
  if (now - installedAt > 60000) {
    installedAt = now;
    installed = fs.existsSync(DATA_DIR);
  }
  return installed;
}

// `others` is how many Claude Code and Codex sessions in Zed are working,
// whose threads Zed keeps the computer awake for too.
function snapshot({ others = 0, now = Date.now() } = {}) {
  if (!zedInstalled(now)) return { agents: [] };
  refreshProcesses();
  if (!zeds.length || !canRead()) return { agents: [] };
  const threads = zedDb.list(now);
  readLog();
  refreshAwake();
  const held = IS_MAC && awakeSeen && !awakeTurnedOff() ? zeds.reduce((n, z) => n + (awake.counts.get(z.pid) || 0), 0) : null;
  return { agents: agentsFrom(threads, zeds, { held, others, now }) };
}

// Zed's threads changed since `floor`, for the history, as threadsDb's
// history() gives them.
const historyThreads = (floor, skip) => zedDb.history(floor, skip);

module.exports = {
  snapshot,
  agentsFrom,
  readThread,
  readThreads,
  threadsDb,
  threadsFile,
  dataDirOf,
  decode,
  firstFolder,
  noteLogLines,
  readAssertions,
  waitingThreads,
  zedProgram,
  hostOf,
  mainPid,
  cliOf,
  focus,
  historyThreads,
  dataDirs,
  logsDir,
  canRead,
};
