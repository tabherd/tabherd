'use strict';

// Runs the tests with Node's test runner, in a temporary folder of their
// own. They make thousands of folders in the system's temporary folder and
// don't remove them; pointed at this one instead, everything they make goes
// when the run ends. Arguments go on to the runner, so this runs one file:
//
//   npm test -- test/todos.test.js

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-run-'));
// os.tmpdir() reads TMPDIR on macOS and Linux, TEMP and TMP on Windows.
const env = { ...process.env, TMPDIR: dir, TEMP: dir, TMP: dir };
const run = spawnSync(process.execPath, ['--test', ...process.argv.slice(2)], { stdio: 'inherit', env });
try {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
} catch (err) {
  console.error(`Couldn't remove the tests' temporary folder ${dir}: ${err.message}`);
}
process.exit(run.status ?? 1);
