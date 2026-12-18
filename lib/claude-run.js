'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const claudeDirs = require('./claude-dirs');
const store = require('./store');

// Asks Claude something in the background, with `claude -p`, for features
// that need it to write: group summaries and the daily "Did I forget
// something?" check. It runs
// with the user's own Claude Code sign-in, from the account Settings picks,
// with none of Claude Code's own tools: only the connectors' tools it's
// given, and nothing that would ask permission. Each run's session ID is
// kept, so its card never shows on the dashboard, and the session isn't
// saved, so it never reaches History either.

const IS_WIN = process.platform === 'win32';
const RUN_MS = 10 * 60 * 1000;
const FIND_MS = 60 * 1000;
const MAX_OUTPUT = 8 * 1024 * 1024;
// Run IDs kept, to leave their cards off the dashboard while they run.
const MAX_IDS = 200;

const ownIds = new Set();
const isOwn = (id) => ownIds.has(id);
function remember(id) {
  ownIds.add(id);
  if (ownIds.size > MAX_IDS) ownIds.delete(ownIds.values().next().value);
}

// Where runs start: a folder of Tabherd's own, so no project's CLAUDE.md or
// settings come into them.
function runDir() {
  const dir = path.join(store.DATA_DIR, 'runs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// The Claude Code program, as [command, ...args before Claude's own]. A
// native install is found on the PATH as it is. npm's install on Windows is a
// .cmd script, which can't be started without a shell, so its package's own
// program is started instead.
function command(env = process.env) {
  if (!IS_WIN) return ['claude'];
  const dirs = (env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) if (fs.existsSync(path.join(dir, 'claude.exe'))) return [path.join(dir, 'claude.exe')];
  for (const dir of dirs) {
    if (!fs.existsSync(path.join(dir, 'claude.cmd'))) continue;
    const pkg = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code');
    for (const exe of [path.join(pkg, 'bin', 'claude.exe'), path.join(pkg, 'claude.exe')]) if (fs.existsSync(exe)) return [exe];
    if (fs.existsSync(path.join(pkg, 'cli.js'))) return [process.execPath, path.join(pkg, 'cli.js')];
  }
  return ['claude'];
}

// The environment for a run from that Claude Code folder.
function envFor(claudeDir) {
  const env = { ...process.env };
  const dir = claudeDirs.watched(claudeDir);
  if (claudeDirs.isDefault(dir)) delete env.CLAUDE_CONFIG_DIR;
  else env.CLAUDE_CONFIG_DIR = dir;
  return env;
}

// Starts Claude with `args`, writes `input` to it, and resolves with what it
// printed: { code, stdout, stderr }, or { error } if it couldn't start.
// `onLine` is given each line it prints, and returning true from it stops it.
function start(args, { input = '', claudeDir, timeoutMs = RUN_MS, onLine, cmd = command() } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd[0], [...cmd.slice(1), ...args], { cwd: runDir(), env: envFor(claudeDir), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ error: err.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    let pending = '';
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ error: 'Claude took too long to answer.' });
    }, timeoutMs);
    child.on('error', (err) => finish({ error: err.code === 'ENOENT' ? "Claude Code isn't installed, or isn't on the PATH." : err.message }));
    child.stdout.on('data', (d) => {
      if (stdout.length < MAX_OUTPUT) stdout += d;
      if (!onLine) return;
      pending += d;
      let i;
      while ((i = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, i);
        pending = pending.slice(i + 1);
        if (onLine(line)) {
          child.kill();
          finish({ code: 0, stdout, stderr, stopped: true });
          return;
        }
      }
    });
    child.stderr.on('data', (d) => {
      if (stderr.length < 64 * 1024) stderr += d;
    });
    child.on('close', (code) => finish({ code, stdout, stderr }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

// Asks Claude `prompt` and resolves with { ok, value } for an answer that
// fits `schema`, or { ok: false, error }. `tools` are the only tools it may
// use, by name, and nothing else is asked about.
async function ask({ prompt, schema, tools = [], claudeDir, model = 'sonnet', timeoutMs, extraArgs = [], cmd } = {}) {
  const id = crypto.randomUUID();
  remember(id);
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    '--tools', tools.length ? 'ToolSearch' : '',
    ...(tools.length ? ['--allowedTools', tools.join(',')] : []),
    '--permission-mode', 'dontAsk',
    '--permission-prompts', 'none',
    '--no-session-persistence',
    '--session-id', id,
    '--model', model,
    ...extraArgs,
  ];
  const r = await start(args, { input: prompt, claudeDir, timeoutMs, cmd });
  if (r.error) return { ok: false, error: r.error };
  let out = null;
  try {
    out = JSON.parse(r.stdout.trim().split('\n').pop());
  } catch {}
  if (!out) return { ok: false, error: firstLine(r.stderr) || `Claude stopped without an answer (exit code ${r.code}).` };
  if (out.is_error || !out.structured_output) return { ok: false, error: firstLine(out.result) || `Claude couldn't answer (${out.subtype || 'error'}).` };
  return { ok: true, value: out.structured_output, cost: Number(out.total_cost_usd) || 0 };
}

const firstLine = (s) => String(s || '').trim().split('\n')[0].slice(0, 300);

// The connectors and MCP servers Claude has from that account, each with its
// tools, as Claude lists them when it starts: [{ name, status, tools }]. It's
// stopped as soon as it has said, before it's asked anything.
async function connectors({ claudeDir, extraArgs = [], cmd } = {}) {
  const id = crypto.randomUUID();
  remember(id);
  let init = null;
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--tools', '', '--no-session-persistence', '--session-id', id, '--model', 'haiku', ...extraArgs];
  const r = await start(args, {
    input: 'Reply with OK.',
    claudeDir,
    timeoutMs: FIND_MS,
    cmd,
    onLine(line) {
      try {
        const m = JSON.parse(line);
        if (m.type === 'system' && m.subtype === 'init') init = m;
      } catch {}
      return Boolean(init);
    },
  });
  if (!init) return { ok: false, error: r.error || firstLine(r.stderr) || "Claude didn't say which connectors it has." };
  const tools = (init.tools || []).filter((t) => typeof t === 'string' && t.startsWith('mcp__'));
  const list = (init.mcp_servers || []).map((s) => {
    const prefix = `mcp__${serverKey(s.name)}__`;
    return { name: s.name, status: s.status, tools: tools.filter((t) => t.startsWith(prefix)) };
  });
  return { ok: true, connectors: list };
}

// How Claude Code names a server in its tools' names: claude.ai Slack is
// mcp__claude_ai_Slack__….
const serverKey = (name) => String(name).replace(/[^A-Za-z0-9_-]/g, '_');

// Words in a tool's name that say it only looks, and words that say it
// changes something. A tool is read-only if its name has one of the first
// and none of the second, so an unclear one is left out.
const READS = new Set(['search', 'read', 'get', 'list', 'fetch', 'find', 'query', 'lookup', 'view', 'history', 'info', 'retrieve', 'download', 'resource', 'resources']);
const WRITES = new Set([
  'send', 'post', 'create', 'update', 'delete', 'remove', 'write', 'draft', 'drafts', 'reply', 'forward', 'add', 'edit', 'set', 'upload', 'archive',
  'move', 'react', 'schedule', 'invite', 'mark', 'save', 'share', 'publish', 'cancel', 'accept', 'decline', 'join', 'leave', 'rename', 'pin',
  'unpin', 'assign', 'close', 'open', 'start', 'stop', 'run', 'execute', 'approve', 'reject', 'submit', 'batch', 'patch', 'put', 'insert',
  'modify', 'copy', 'invoke', 'trigger', 'enable', 'disable', 'flag', 'label', 'snooze', 'mute', 'block', 'kick', 'ban',
]);
function readOnly(tool) {
  const name = String(tool).split('__').pop();
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return words.some((w) => READS.has(w)) && !words.some((w) => WRITES.has(w));
}

module.exports = { ask, connectors, readOnly, serverKey, isOwn, command };
