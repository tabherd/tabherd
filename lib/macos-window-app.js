'use strict';

// The dashboard's window on macOS when the desktop app isn't installed.
// lib/macos-window.js makes this into a small app with osacompile, a
// stay-open applet, with the dashboard's address and the log's path in place
// of the two placeholders below. It runs as JavaScript for Automation, not in
// Node: ObjC and $ are its bridge to macOS's own frameworks, and a method that
// takes nothing is called by naming it, as `win.center` does.
//
// The page is in WKWebView, macOS's own web view, as in the desktop app. Links
// that would open a new window open in the default browser, sound plays
// without a click, the page can keep the window on top, and closing the window
// quits the app. If the window can't be made, the dashboard opens in the
// default browser instead, and the log says why.

/* global ObjC, $ */

const DASHBOARD = '%%DASHBOARD%%';
const LOG = '%%LOG%%';

// AppKit's and WebKit's values, which the bridge may not know by name.
const WINDOW_STYLE = 1 | 2 | 4 | 8; // titled, closable, miniaturizable, resizable
const BACKING_BUFFERED = 2;
const NORMAL_LEVEL = 0;
const FLOATING_LEVEL = 3;
const AT_DOCUMENT_START = 0;
const NO_MEDIA_WAITS_FOR_A_CLICK = 0;
const UTF8 = 4;

// The page's window.tabherdApp, as the desktop app gives it, for keeping the
// window on top. The title bar stays the system's, so it has no titleBar.
const PAGE_SCRIPT = `window.tabherdApp = {
  seeThrough: false,
  setOnTop: async (on) => window.webkit.messageHandlers.tabherd.postMessage({ onTop: !!on }),
};`;

// Kept while the app runs: AppKit and WebKit hold their delegates weakly.
let win = null;
let webView = null;
let handler = null;
let followTitle = true;

const errors = [];
function log(err) {
  errors.push(`${new Date().toISOString()} ${err}`);
  try {
    $(`${errors.join('\n')}\n`).writeToFileAtomicallyEncodingError(LOG, true, UTF8, null);
  } catch {}
}

// What makes the window better but which it can do without.
function optional(step) {
  try {
    step();
  } catch (err) {
    log(err);
  }
}

function registerHandler() {
  ObjC.registerSubclass({
    name: 'TabherdWindowHandler',
    methods: {
      'windowWillClose:': {
        types: ['void', ['id']],
        implementation: () => {
          $.NSApplication.sharedApplication.terminate(null);
        },
      },
      // target="_blank" and window.open.
      'webView:createWebViewWithConfiguration:forNavigationAction:windowFeatures:': {
        types: ['id', ['id', 'id', 'id', 'id']],
        implementation: (view, configuration, action) => {
          $.NSWorkspace.sharedWorkspace.openURL(action.request.URL);
          return null;
        },
      },
      // WebKit ended the page's process, as it may when memory runs short.
      'webViewWebContentProcessDidTerminate:': {
        types: ['void', ['id']],
        implementation: (view) => {
          view.reload;
        },
      },
      // tabherdApp.setOnTop.
      'userContentController:didReceiveScriptMessage:': {
        types: ['void', ['id', 'id']],
        implementation: (controller, message) => {
          const body = ObjC.deepUnwrap(message.body) || {};
          if ('onTop' in body) win.setLevel(body.onTop ? FLOATING_LEVEL : NORMAL_LEVEL);
        },
      },
    },
  });
}

// The menu bar, with the Edit menu the web view needs for copying and pasting
// with the keyboard.
function mainMenu() {
  const item = (title, action, key = '') => $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title, action, key);
  const menu = (title, items) => {
    const submenu = $.NSMenu.alloc.initWithTitle(title);
    for (const i of items) submenu.addItem(i || $.NSMenuItem.separatorItem);
    const holder = item(title, null);
    holder.setSubmenu(submenu);
    return holder;
  };
  const reload = item('Reload', 'reload:', 'r');
  reload.setTarget(webView);
  const bar = $.NSMenu.alloc.init;
  bar.addItem(menu('Tabherd', [item('Hide Tabherd', 'hide:', 'h'), null, item('Quit Tabherd', 'terminate:', 'q')]));
  bar.addItem(menu('Edit', [item('Undo', 'undo:', 'z'), item('Redo', 'redo:', 'Z'), null, item('Cut', 'cut:', 'x'), item('Copy', 'copy:', 'c'), item('Paste', 'paste:', 'v'), item('Select All', 'selectAll:', 'a')]));
  bar.addItem(menu('View', [reload]));
  bar.addItem(menu('Window', [item('Minimize', 'performMiniaturize:', 'm'), item('Zoom', 'performZoom:'), null, item('Close', 'performClose:', 'w')]));
  return bar;
}

function makeWindow() {
  registerHandler();
  handler = $.TabherdWindowHandler.alloc.init;
  const app = $.NSApplication.sharedApplication;

  const configuration = $.WKWebViewConfiguration.alloc.init;
  optional(() => configuration.setMediaTypesRequiringUserActionForPlayback(NO_MEDIA_WAITS_FOR_A_CLICK));
  optional(() => {
    const content = configuration.userContentController;
    content.addScriptMessageHandlerName(handler, 'tabherd');
    content.addUserScript($.WKUserScript.alloc.initWithSourceInjectionTimeForMainFrameOnly(PAGE_SCRIPT, AT_DOCUMENT_START, true));
  });

  const frame = $.NSMakeRect(0, 0, 1280, 860);
  webView = $.WKWebView.alloc.initWithFrameConfiguration(frame, configuration);
  webView.setUIDelegate(handler);
  webView.setNavigationDelegate(handler);

  win = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(frame, WINDOW_STYLE, BACKING_BUFFERED, false);
  win.setReleasedWhenClosed(false);
  win.setTitle('Tabherd');
  win.setContentView(webView);
  win.setDelegate(handler);
  optional(() => win.setContentMinSize($.NSMakeSize(420, 320)));
  // Where it was when it last closed, or the middle of the screen.
  win.center;
  optional(() => {
    win.setFrameUsingName('Tabherd');
    win.setFrameAutosaveName('Tabherd');
  });
  optional(() => app.setMainMenu(mainMenu()));

  webView.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString(DASHBOARD)));
  win.makeKeyAndOrderFront(null);
  app.activateIgnoringOtherApps(true);
}

function run() {
  try {
    ObjC.import('Cocoa');
    ObjC.import('WebKit');
    makeWindow();
  } catch (err) {
    log(err);
    $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(DASHBOARD));
    $.NSApplication.sharedApplication.terminate(null);
  }
}

// Opening the app while it's open, as `tabherd` does, brings its window
// forward.
function reopen() {
  if (!win) return;
  if (win.isMiniaturized) win.deminiaturize(null);
  win.makeKeyAndOrderFront(null);
}

// Every second, the window's title follows the page's, which counts the
// sessions waiting on you.
function idle() {
  if (followTitle && webView) {
    try {
      const title = ObjC.unwrap(webView.title);
      if (title && title !== ObjC.unwrap(win.title)) win.setTitle(title);
    } catch (err) {
      followTitle = false;
      log(err);
    }
  }
  return 1;
}
