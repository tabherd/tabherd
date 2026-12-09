'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { appSource, icns }= require('../lib/macos-window');
const { desktopApp } = require('../lib/open-dashboard');

test("the window's script gets the dashboard's address and the log's path as strings", () => {
  const log = "/Users/o'neil/.tabherd/window.log";
  const source = appSource('http://localhost:4317', log);
  assert.ok(source.includes('const DASHBOARD = "http://localhost:4317";'));
  assert.ok(source.includes(`const LOG = ${JSON.stringify(log)};`));
  assert.ok(!source.includes('%%'), 'no placeholder is left');
  // It parses; osascript runs it.
  new vm.Script(source);
});

test('the icon is an .icns holding the PNGs at 128, 256 and 512', () => {
  const data = icns();
  assert.equal(data.toString('ascii', 0, 4), 'icns');
  assert.equal(data.readUInt32BE(4), data.length);
  const types = [];
  for (let at = 8; at < data.length; at += data.readUInt32BE(at + 4)) {
    types.push(data.toString('ascii', at, at + 4));
    assert.equal(data.toString('ascii', at + 9, at + 12), 'PNG');
  }
  assert.deepEqual(types, ['ic07', 'ic08', 'ic09']);
});

test("the desktop app opens the dashboard on its own port, and the launcher `tabherd --install` makes doesn't count", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-apps-'));
  const system = path.join(dir, 'system');
  const home = path.join(dir, 'home');
  // The launcher: a script, with no Node beside it.
  fs.mkdirSync(path.join(home, 'Tabherd.app', 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Tabherd.app', 'Contents', 'MacOS', 'Tabherd'), '#!/bin/sh\n');
  assert.equal(desktopApp('http://localhost:4317', [system, home]), null);
  // The desktop app.
  fs.mkdirSync(path.join(system, 'Tabherd.app', 'Contents', 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(system, 'Tabherd.app', 'Contents', 'MacOS', 'node'), '');
  assert.equal(desktopApp('http://localhost:4317', [system, home]), path.join(system, 'Tabherd.app'));
  // It can't be told another port.
  assert.equal(desktopApp('http://localhost:5000', [system, home]), null);
});
