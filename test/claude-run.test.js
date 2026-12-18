'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.TABHERD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-test-'));
const claudeRun = require('../lib/claude-run');

// A stand-in for Claude Code: it writes what it was started with to a file,
// then answers as -p does, or lists its connectors as stream-json's first
// line and waits to be stopped.
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tabherd-claude-'));
const SEEN = path.join(DIR, 'seen.json');
const FAKE = path.join(DIR, 'claude.js');
fs.writeFileSync(
  FAKE,
  `const fs = require('fs');
let input = '';
process.stdin.on('data', (d) => (input += d)).on('end', () => {
  const args = process.argv.slice(2);
  fs.writeFileSync(${JSON.stringify(SEEN)}, JSON.stringify({ args, input, cwd: process.cwd(), config: process.env.CLAUDE_CONFIG_DIR || null }));
  const mode = process.env.FAKE_CLAUDE;
  if (args.includes('stream-json')) {
    console.log(JSON.stringify({ type: 'system', subtype: 'init', mcp_servers: [{ name: 'claude.ai Slack', status: 'connected' }, { name: 'mail', status: 'connected' }],
      tools: ['Read', 'mcp__claude_ai_Slack__slack_search_public', 'mcp__claude_ai_Slack__slack_send_message', 'mcp__mail__list_messages'] }));
    setInterval(() => {}, 1000);
    return;
  }
  if (mode === 'fail') { console.error('Not logged in'); process.exit(1); }
  if (mode === 'refused') { console.log(JSON.stringify({ type: 'result', subtype: 'error_max_turns', is_error: true, result: 'It ran out of turns' })); return; }
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: '', structured_output: { items: [] }, total_cost_usd: 0.01 }));
});
`,
);
const cmd = [process.execPath, FAKE];
const seen = () => JSON.parse(fs.readFileSync(SEEN, 'utf8'));

test('a question goes to Claude with only the tools given, and nothing to ask about', async () => {
  delete process.env.FAKE_CLAUDE;
  const r = await claudeRun.ask({ prompt: 'What did I forget?', schema: { type: 'object' }, tools: ['mcp__mail__list_messages'], cmd });
  assert.deepEqual(r, { ok: true, value: { items: [] }, cost: 0.01 });
  const { args, input, cwd } = seen();
  assert.equal(input, 'What did I forget?', 'the prompt goes in on stdin, not the command line');
  const after = (flag) => args[args.indexOf(flag) + 1];
  assert.equal(after('--permission-mode'), 'dontAsk');
  assert.equal(after('--allowedTools'), 'mcp__mail__list_messages');
  assert.equal(after('--tools'), 'ToolSearch', "Claude Code's own tools are off, apart from finding the connectors' ones");
  assert.ok(args.includes('--no-session-persistence'));
  assert.ok(claudeRun.isOwn(after('--session-id')), 'its card is kept off the dashboard');
  // As the system names them: on macOS, the temporary folder /var is /private/var.
  assert.equal(fs.realpathSync(cwd), fs.realpathSync(path.join(process.env.TABHERD_DATA_DIR, 'runs')), "run in Tabherd's own folder, away from any project");
});

test('without tools, it has none at all', async () => {
  await claudeRun.ask({ prompt: 'x', schema: {}, cmd });
  const { args } = seen();
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(!args.includes('--allowedTools'));
});

test("a run that fails says why, from what Claude printed", async () => {
  process.env.FAKE_CLAUDE = 'fail';
  assert.deepEqual(await claudeRun.ask({ prompt: 'x', schema: {}, cmd }), { ok: false, error: 'Not logged in' });
  process.env.FAKE_CLAUDE = 'refused';
  assert.deepEqual(await claudeRun.ask({ prompt: 'x', schema: {}, cmd }), { ok: false, error: 'It ran out of turns' });
  delete process.env.FAKE_CLAUDE;
  const missing = await claudeRun.ask({ prompt: 'x', schema: {}, cmd: [path.join(DIR, 'no-such-claude')] });
  assert.equal(missing.ok, false);
});

test("connectors are listed with their tools, and Claude is stopped before it's asked anything", async () => {
  const r = await claudeRun.connectors({ cmd });
  assert.deepEqual(r, {
    ok: true,
    connectors: [
      { name: 'claude.ai Slack', status: 'connected', tools: ['mcp__claude_ai_Slack__slack_search_public', 'mcp__claude_ai_Slack__slack_send_message'] },
      { name: 'mail', status: 'connected', tools: ['mcp__mail__list_messages'] },
    ],
  });
});

test('only tools whose names say they read are read-only', () => {
  for (const t of ['slack_search_public', 'slack_read_thread', 'outlook_email_search', 'read_resource', 'getMessages', 'list_channels', 'fetch'])
    assert.equal(claudeRun.readOnly(`mcp__x__${t}`), true, t);
  for (const t of ['slack_send_message', 'create_draft', 'deleteEmail', 'search_and_delete', 'reply_all', 'mark_read', 'update_page', 'summarize', 'do_thing'])
    assert.equal(claudeRun.readOnly(`mcp__x__${t}`), false, t);
});

test("a server's name becomes its tools' prefix as Claude Code writes it", () => {
  assert.equal(claudeRun.serverKey('claude.ai Slack'), 'claude_ai_Slack');
  assert.equal(claudeRun.serverKey('my-mail'), 'my-mail');
});
