'use strict';

// Opens the dashboard. On macOS it's in a window of its own, never a browser:
// the desktop app's if that's installed, or else one made with macOS's own web
// view (see macos-window.js). On Linux, a Chromium-based browser can show it
// as an app window, with no tabs or address bar, as the Windows launcher does
// with Edge; otherwise it opens in the default browser.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { windowApp } = require('./macos-window');

const LINUX_BROWSERS = ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser', 'chromium', 'chromium-browser', 'vivaldi'];

function detached(cmd, args) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

const onPath = (cmd) =>
  (process.env.PATH || '').split(':').some((dir) => {
    try {
      fs.accessSync(`${dir}/${cmd}`, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });

// The macOS desktop app, if it's installed and shows this dashboard: it uses
// port 4317, as `open` can't tell it another. It has its Node beside it, which
// the Tabherd.app that `tabherd --install` makes doesn't.
function desktopApp(url, dirs = ['/Applications', path.join(os.homedir(), 'Applications')]) {
  if (new URL(url).port !== '4317') return null;
  return dirs.map((dir) => path.join(dir, 'Tabherd.app')).find((app) => fs.existsSync(path.join(app, 'Contents', 'MacOS', 'node'))) || null;
}

function macosApp(url) {
  try {
    return desktopApp(url) || windowApp(url);
  } catch (err) {
    console.error(`Couldn't make the dashboard's window, so it opens in your browser: ${err.message}`);
    return null;
  }
}

function openDashboard(url) {
  if (process.platform === 'win32') return detached('cmd.exe', ['/c', 'start', '', url]);
  if (process.platform === 'darwin') {
    const app = macosApp(url);
    return detached('open', app ? ['-a', app] : [url]);
  }
  const browser = LINUX_BROWSERS.find(onPath);
  return browser ? detached(browser, [`--app=${url}`]) : detached('xdg-open', [url]);
}

module.exports = { openDashboard, desktopApp };
