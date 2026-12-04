'use strict';

// Facts about running processes, by PID: their names, memory, and when they
// started. When a process started tells it from another that's since been
// given the same PID, as Windows does soon and every system does in time.

const path = require('path');
const { execFile } = require('child_process');

const IS_WIN = process.platform === 'win32';
// The Unix epoch as a Windows FILETIME, in 100 ns since 1601.
const FILETIME_EPOCH = 116444736e9;

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) =>
      resolve(err && !stdout ? null : String(stdout)),
    );
  });
}

// How long ps says a process has run, [[dd-]hh:]mm:ss, in ms.
function elapsed(t) {
  const m = String(t).match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  return m ? (((Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1000 : null;
}

// Name, start time and memory for the given PIDs: Map(pid -> { name, start,
// startedAt, memBytes }), or null if they couldn't be read. `startedAt` is
// when the process started, in ms, to the second where ps gives it. On
// Windows, `start` is the same as a FILETIME, the unit Claude Code records as
// procStart.
async function query(pids) {
  const info = new Map();
  if (!pids.length) return info;
  if (IS_WIN) {
    const script =
      `Get-Process -Id ${pids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { ` +
      `'{0}|{1}|{2}|{3}' -f $_.Id, $_.ProcessName, $(try { $_.StartTime.ToFileTimeUtc() } catch { '' }), $_.WorkingSet64 }`;
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
    if (out === null) return null;
    for (const line of out.split(/\r?\n/)) {
      const [pid, name, start, ws] = line.trim().split('|');
      if (!pid) continue;
      const ft = start ? Number(start) : null;
      info.set(Number(pid), { name, start: ft, startedAt: ft ? (ft - FILETIME_EPOCH) / 1e4 : null, memBytes: Number(ws) || null });
    }
  } else {
    const out = await run('ps', ['-o', 'pid=,rss=,etime=,comm=', '-p', pids.join(',')]);
    if (out === null) return null;
    const now = Date.now();
    for (const line of out.split('\n')) {
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
      if (!m) continue;
      const ran = elapsed(m[3]);
      info.set(Number(m[1]), { name: path.basename(m[4]), start: null, startedAt: ran === null ? null : now - ran, memBytes: Number(m[2]) * 1024 });
    }
  }
  return info;
}

module.exports = { query, run, elapsed };
