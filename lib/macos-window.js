'use strict';

// The dashboard in a window of its own on macOS without the desktop app: for
// `tabherd` from Homebrew, a download or npm, and on Intel Macs, which the
// desktop app doesn't support. The page is in WKWebView, macOS's own web view,
// as in the desktop app, so no browser is involved: none of its memory,
// extensions or profile come with it.
//
// The window is a small app, Tabherd.app in ~/.tabherd, made on this Mac from
// macos-window-app.js by osacompile, which every Mac has, and signed ad hoc,
// as Apple silicon needs. Nothing is downloaded or built in advance. It's made
// again only when its script, the dashboard's address, the icon or this file
// changes. Opening it while it's open brings its window forward.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.join(__dirname, 'macos-window-app.js');
const ICONS = path.join(__dirname, '..', 'public', 'icons');
const BUNDLE_ID = 'io.github.tleeadams.tabherd.window';

// An .icns file holding PNG images at the sizes macOS uses.
function icns() {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, 'ascii');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([
    ['ic07', 128],
    ['ic08', 256],
    ['ic09', 512],
  ].map(([type, size]) => chunk(type, fs.readFileSync(path.join(ICONS, `tabherd-${size}.png`)))));
  return chunk('icns', body);
}

// The app's script, with the dashboard's address and the log's path in it.
function appSource(url, log) {
  return fs
    .readFileSync(SCRIPT, 'utf8')
    .replace("const DASHBOARD = '%%DASHBOARD%%';", () => `const DASHBOARD = ${JSON.stringify(url)};`)
    .replace("const LOG = '%%LOG%%';", () => `const LOG = ${JSON.stringify(log)};`);
}

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });

// The window's app for the dashboard at url, made if it isn't already. Its
// log, window.log beside it, says what went wrong if the window didn't open.
function windowApp(url, dir = require('./store').DATA_DIR) {
  const app = path.join(dir, 'Tabherd.app');
  const source = appSource(url, path.join(dir, 'window.log'));
  const icon = icns();
  const stamp = crypto.createHash('sha256').update(source).update(icon).update(fs.readFileSync(__filename)).digest('hex');
  try {
    if (fs.readFileSync(path.join(app, 'Contents', 'Resources', 'tabherd.stamp'), 'utf8') === stamp) return app;
  } catch {}
  fs.mkdirSync(dir, { recursive: true });
  // Made beside where it goes, then moved into place.
  const work = fs.mkdtempSync(path.join(dir, '.window-'));
  try {
    const script = path.join(work, 'window.js');
    const made = path.join(work, 'Tabherd.app');
    fs.writeFileSync(script, source);
    run('osacompile', ['-l', 'JavaScript', '-s', '-o', made, script]);
    const resources = path.join(made, 'Contents', 'Resources');
    const plist = path.join(made, 'Contents', 'Info.plist');
    // Its own identifier, so its window position and web storage are its own,
    // not the desktop app's. The dashboard is plain HTTP on localhost, which
    // macOS would otherwise block in an app's web view.
    run('plutil', ['-replace', 'CFBundleIdentifier', '-string', BUNDLE_ID, plist]);
    run('plutil', ['-replace', 'NSAppTransportSecurity', '-json', '{"NSAllowsLocalNetworking":true}', plist]);
    // Tabherd's icon in place of a script's. An asset catalog's icon would
    // come first, where osacompile gives one.
    try {
      run('plutil', ['-remove', 'CFBundleIconName', plist]);
    } catch {}
    fs.rmSync(path.join(resources, 'Assets.car'), { force: true });
    fs.writeFileSync(path.join(resources, 'applet.icns'), icon);
    fs.writeFileSync(path.join(resources, 'tabherd.stamp'), stamp);
    // Signed again, as the changes broke osacompile's signature.
    run('codesign', ['--force', '--sign', '-', made]);
    fs.rmSync(app, { recursive: true, force: true });
    fs.renameSync(made, app);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return app;
}

module.exports = { windowApp, appSource, icns };
