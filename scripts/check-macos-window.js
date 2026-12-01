#!/usr/bin/env node
'use strict';

// Checks the dashboard's window on macOS (lib/macos-window.js) with a
// stand-in page, not the dashboard: makes the window's app in a folder of its
// own, opens it, and waits for the page to say it loaded there with
// tabherdApp. Then it opens the app again, which should bring the same window
// forward rather than start another, and quits it. CI runs it on a macOS
// runner when the window changes.
//
//   npm run check-macos-window
//
// A window comes forward for a few seconds while it runs.

const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { windowApp } = require('../lib/macos-window');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Says what the window gave it, as soon as it loads.
const PAGE = `<!doctype html>
<title>Stand-in</title>
<script>
  addEventListener('load', () => fetch('/loaded?' + new URLSearchParams({ onTop: typeof window.tabherdApp?.setOnTop })));
</script>`;

// The processes running this app.
const running = (app) => (spawnSync('pgrep', ['-f', `${app}/Contents/MacOS/`], { encoding: 'utf8' }).stdout.match(/\d+/g) || []).length;

async function main() {
  if (process.platform !== 'darwin') throw new Error('This checks the macOS window, so it runs on a Mac.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-window-'));
  let loaded;
  const reported = new Promise((resolve) => (loaded = resolve));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/loaded') loaded(Object.fromEntries(url.searchParams));
    res.setHeader('content-type', 'text/html');
    res.end(PAGE);
  });
  // As the dashboard's server listens, with the window asking for localhost.
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${server.address().port}`;
  let app = null;
  try {
    let started = Date.now();
    app = windowApp(url, dir);
    console.log(`Made ${app} in ${Date.now() - started} ms.`);
    const stamp = fs.statSync(path.join(app, 'Contents', 'Resources', 'tabherd.stamp')).mtimeMs;
    windowApp(url, dir);
    assert.equal(fs.statSync(path.join(app, 'Contents', 'Resources', 'tabherd.stamp')).mtimeMs, stamp, 'made once, not again for the same dashboard');
    execFileSync('codesign', ['--verify', '--strict', app]);

    started = Date.now();
    execFileSync('open', ['-a', app]);
    const page = await Promise.race([reported, pause(60000).then(() => null)]);
    const log = path.join(dir, 'window.log');
    if (fs.existsSync(log)) console.log(`window.log:\n${fs.readFileSync(log, 'utf8')}`);
    assert.ok(page, "the page didn't load in the window within a minute");
    console.log(`The page loaded in the window in ${Date.now() - started} ms.`);
    assert.equal(page.onTop, 'function', 'the page has tabherdApp.setOnTop');
    assert.ok(!fs.existsSync(log), 'nothing went wrong');

    execFileSync('open', ['-a', app]);
    await pause(3000);
    assert.equal(running(app), 1, 'opening it again brings the same window forward');
    console.log('The window works.');
  } finally {
    if (app) spawnSync('pkill', ['-f', `${app}/Contents/MacOS/`]);
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
