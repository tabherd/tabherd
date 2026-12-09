'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

// Ticket trackers: Jira sites, Linear, GitHub Issues and Zendesk, each with
// its sign-in. They're kept in settings.json, encrypted, and set in
// Settings → Tickets. A token never goes back to the page. See
// docs/ticket-links.md.

const TYPES = ['jira', 'linear', 'github', 'zendesk'];
const MAX_TRACKERS = 20;
const MAX_PREFIXES = 50;
const REQUEST_MS = 10000;
// Where Linear's API and Atlassian's gateway for scoped Jira tokens are.
// Tests point them at stand-ins.
const endpoints = { linear: 'https://api.linear.app/graphql', atlassian: 'https://api.atlassian.com' };

const text = (value, max) => (typeof value === 'string' && value.length <= max && !/[\r\n]/.test(value) ? value.trim() : undefined);

// An https address, or http on this computer, without a login in it.
function address(value) {
  const v = text(value, 500)?.replace(/\/+$/, '');
  if (!v) return undefined;
  try {
    const u = new URL(v);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
    return (u.protocol === 'https:' || (u.protocol === 'http:' && local)) && !u.username && !u.password && !u.search && !u.hash ? v : undefined;
  } catch {
    return undefined;
  }
}

// ABC, OPS: a project or team key's letters, upper case.
function prefixes(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > MAX_PREFIXES) return undefined;
  const out = [];
  for (const p of list) {
    const v = typeof p === 'string' ? p.trim().toUpperCase() : '';
    if (!/^[A-Z][A-Z0-9_]{0,19}$/.test(v)) return undefined;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

// Statuses by name, as Settings ticks or unticks them: those a tracker
// doesn't import from, and those its tickets are blocked in.
const MAX_SKIPPED = 200;
function statusNames(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > MAX_SKIPPED) return undefined;
  const out = [];
  for (const s of list) {
    const v = text(s, 100);
    if (!v) return undefined;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

// The folder a tracker's imported to-dos start in: a full path, or empty for
// To-dos' Start in. Whether it exists is checked when it's saved, not after,
// so a folder that's gone doesn't lose the tracker.
function importFolder(value) {
  if (value === undefined || value === '') return '';
  return typeof value === 'string' && value.length <= 1000 && path.isAbsolute(value) ? path.resolve(value) : undefined;
}

// What's typed as that folder, with ~ for the home folder, if it's a folder
// on this computer; empty if nothing was.
function existingFolder(value) {
  if (typeof value !== 'string' || value.length > 1000) return undefined;
  const p = value.trim().replace(/^~(?=$|[\\/])/, os.homedir());
  if (!p) return '';
  if (!path.isAbsolute(p)) return undefined;
  try {
    return fs.statSync(p).isDirectory() ? path.resolve(p) : undefined;
  } catch {
    return undefined;
  }
}

// A tracker as saved, or undefined if it isn't valid.
function clean(t) {
  if (!t || typeof t !== 'object' || !TYPES.includes(t.type)) return undefined;
  const id = typeof t.id === 'string' && /^[0-9a-f-]{36}$/i.test(t.id) ? t.id : undefined;
  const name = text(t.name, 60);
  const token = t.token === undefined ? '' : text(t.token, 4000);
  const email = t.email === undefined ? '' : text(t.email, 200);
  const list = prefixes(t.prefixes);
  const folder = importFolder(t.importFolder);
  const skip = statusNames(t.skipStatuses);
  // Zendesk's Pending waits on the requester, and On-hold on a third party.
  const blocked = t.blockedStatuses === undefined && t.type === 'zendesk' ? ['Pending', 'Hold'] : statusNames(t.blockedStatuses);
  const least = t.minPriority === undefined || t.minPriority === '' ? '' : PRIORITIES.includes(t.minPriority) ? t.minPriority : undefined;
  if (!id || !name || token === undefined || email === undefined || !list || folder === undefined || !skip || !blocked || least === undefined) return undefined;
  const needsAddress = t.type === 'jira' || t.type === 'zendesk';
  const url = needsAddress ? address(t.url) : '';
  if (url === undefined) return undefined;
  return {
    id,
    type: t.type,
    name,
    url,
    // Jira and Zendesk sign in with an email and token. Without an email, a
    // Jira token is a Data Center personal access token.
    email: t.type === 'jira' || t.type === 'zendesk' ? email : '',
    // Zendesk: an API token, or an OAuth access token.
    auth: t.type === 'zendesk' && t.auth === 'oauth' ? 'oauth' : 'token',
    prefixes: t.type === 'github' ? [] : list,
    // GitHub uses gh's own sign-in.
    token: t.type === 'github' ? '' : token,
    // Whether the tickets assigned to you become to-dos, and where they start.
    import: t.import === true,
    importFolder: folder,
    // GitHub imports open issues, so it has no statuses to leave out.
    skipStatuses: t.type === 'github' ? [] : skip,
    // The least pressing priority it imports, or '' for any priority, or none.
    minPriority: least,
    // The statuses its tickets are blocked in, waiting on others, as
    // Settings ticked them. GitHub's issues are only open, so its are
    // blocked only by other issues.
    blockedStatuses: t.type === 'github' ? [] : blocked,
  };
}

function cleanList(list) {
  if (!Array.isArray(list) || list.length > MAX_TRACKERS) return undefined;
  const out = list.map(clean);
  return out.includes(undefined) ? undefined : out;
}

// What the page may see: everything but the token, which only says if it's set.
const forPage = (list) => list.map(({ token, ...t }) => ({ ...t, tokenSet: Boolean(token) }));

const ERRORS = {
  type: 'Choose Jira, Linear, GitHub Issues or Zendesk.',
  name: 'Give it a name, of up to 60 characters.',
  url: 'Give its address, such as https://example.atlassian.net.',
  prefixes: 'Key prefixes are letters and digits, starting with a letter, such as ABC.',
  importFolder: "That isn't a folder on this computer. Give its full path, or leave it empty.",
  skipStatuses: `Leave out at most ${MAX_SKIPPED} statuses, each named in up to 100 characters.`,
  blockedStatuses: `Tick at most ${MAX_SKIPPED} statuses as blocked, each named in up to 100 characters.`,
  full: `There can be at most ${MAX_TRACKERS} trackers.`,
};

// The list with one tracker added or changed. A token left out is kept; an
// empty one is cleared.
function save(list, incoming) {
  if (!incoming || typeof incoming !== 'object' || !TYPES.includes(incoming.type)) return { ok: false, error: ERRORS.type };
  const old = list.find((t) => t.id === incoming.id);
  if (!old && list.length >= MAX_TRACKERS) return { ok: false, error: ERRORS.full };
  const folder = existingFolder(incoming.importFolder ?? '');
  if (folder === undefined) return { ok: false, error: ERRORS.importFolder };
  const merged = { ...incoming, id: old ? old.id : crypto.randomUUID(), token: incoming.token === undefined ? old?.token || '' : incoming.token, importFolder: folder };
  const tracker = clean(merged);
  if (!tracker) {
    if (!text(merged.name, 60)) return { ok: false, error: ERRORS.name };
    if (!prefixes(merged.prefixes)) return { ok: false, error: ERRORS.prefixes };
    if ((merged.type === 'jira' || merged.type === 'zendesk') && !address(merged.url)) return { ok: false, error: ERRORS.url };
    if (!statusNames(merged.skipStatuses)) return { ok: false, error: ERRORS.skipStatuses };
    if (!statusNames(merged.blockedStatuses)) return { ok: false, error: ERRORS.blockedStatuses };
    return { ok: false, error: 'Not a valid tracker.' };
  }
  return { ok: true, tracker, list: old ? list.map((t) => (t.id === old.id ? tracker : t)) : [...list, tracker] };
}

const remove = (list, id) => list.filter((t) => t.id !== id);

// ---- signing in ----------------------------------------------------------------

async function request(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Accept: 'application/json', ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(REQUEST_MS),
    redirect: 'error',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

const basic = (user, pass) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

function jiraAuth(t) {
  return t.email ? basic(t.email, t.token) : `Bearer ${t.token}`;
}

// The base address that takes this tracker's token: the site, or for a
// scoped Cloud token, Atlassian's gateway with the site's cloud ID. Kept per
// tracker and token, so it's found once.
const jiraBases = new Map();
const jiraKey = (t) => `${t.id}:${crypto.createHash('sha256').update(`${t.url} ${t.email} ${t.token}`).digest('hex')}`;

// Jira Cloud's API is version 3. Data Center, signed in with a personal
// access token rather than an email, has version 2.
const jiraApi = (t) => (t.email ? '/rest/api/3' : '/rest/api/2');
const refused = (status) => status === 401 || status === 403;

// Asks a Jira site, at the address that takes its token. A refused request
// did nothing, so it's safe to send again through the gateway.
async function jiraCall(t, route, { method = 'GET', body } = {}) {
  const known = jiraBases.get(jiraKey(t));
  const options = { method, headers: { Authorization: jiraAuth(t) }, body };
  if (known) return request(`${known}${jiraApi(t)}${route}`, options);
  let base = t.url;
  let answer = await request(`${base}${jiraApi(t)}${route}`, options);
  if (refused(answer.status) && t.email) {
    // A scoped token is refused at the site's own address.
    const tenant = await request(`${t.url}/_edge/tenant_info`);
    if (tenant.data?.cloudId && /^[0-9a-f-]{36}$/i.test(tenant.data.cloudId)) {
      const gateway = `${endpoints.atlassian}/ex/jira/${tenant.data.cloudId}`;
      const through = await request(`${gateway}${jiraApi(t)}${route}`, options);
      if (!refused(through.status)) [base, answer] = [gateway, through];
    }
  }
  // Signed in, whether or not what was asked for is there.
  if ([200, 201, 204, 404].includes(answer.status)) jiraBases.set(jiraKey(t), base);
  return answer;
}

const jiraGet = (t, route) => jiraCall(t, route);

const jiraMyself = (t) => jiraGet(t, '/myself');

// Runs gh; tests swap it for a stand-in.
let gh = (args) =>
  new Promise((resolve) => {
    execFile('gh', args, { timeout: REQUEST_MS, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve(err ? { ok: false, missing: err.code === 'ENOENT', stdout: '', stderr: String(stderr || '') } : { ok: true, stdout });
    });
  });
const useGh = (fn) => {
  gh = fn;
};

// Signs in and says as whom: { ok, as } or { ok: false, error }. Nothing in an
// error comes from the token.
async function test(t) {
  try {
    if (t.type === 'github') {
      const r = await gh(['api', 'user', '--jq', '.login']);
      if (r.missing) return { ok: false, error: "GitHub's command-line tool, gh, isn't installed. Get it from cli.github.com." };
      if (!r.ok || !r.stdout.trim()) return { ok: false, error: "gh isn't signed in. Run gh auth login." };
      return { ok: true, as: r.stdout.trim() };
    }
    if (!t.token) return { ok: false, error: 'Set its token first.' };
    if (t.type === 'jira') {
      const r = await jiraMyself(t);
      if (r.status === 200) return { ok: true, as: r.data?.displayName || r.data?.emailAddress || 'you' };
      if (r.status === 401 || r.status === 403) return { ok: false, error: 'Jira refused the sign-in. Check the email and API token.' };
      return { ok: false, error: `Jira answered ${r.status}. Check the site's address.` };
    }
    if (t.type === 'linear') {
      const r = await request(endpoints.linear, { method: 'POST', headers: { Authorization: t.token }, body: { query: '{ viewer { name } }' } });
      if (r.status === 200 && r.data?.data?.viewer) return { ok: true, as: r.data.data.viewer.name || 'you' };
      return { ok: false, error: 'Linear refused the key. Check it in Linear → Settings → Security & access.' };
    }
    if (t.type === 'zendesk') {
      const auth = t.auth === 'oauth' ? `Bearer ${t.token}` : basic(`${t.email}/token`, t.token);
      const r = await request(`${t.url}/api/v2/users/me.json`, { headers: { Authorization: auth } });
      // Zendesk answers a refused sign-in with an anonymous user.
      if (r.status === 200 && r.data?.user?.id) return { ok: true, as: r.data.user.name || r.data.user.email || 'you' };
      if (r.status === 200 || r.status === 401 || r.status === 403) return { ok: false, error: 'Zendesk refused the sign-in. Check the email and token, and that API token access is on in Admin Center.' };
      return { ok: false, error: `Zendesk answered ${r.status}. Check the address.` };
    }
    return { ok: false, error: ERRORS.type };
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it. Check the address and your connection." };
  }
}

// ---- reading tickets ------------------------------------------------------------

// Each tracker's statuses, in the dashboard's groups: to do, in progress,
// done, and closed without being done.
const JIRA_CATEGORY = { new: 'todo', indeterminate: 'progress', done: 'done' };
const LINEAR_STATE = { triage: 'todo', backlog: 'todo', unstarted: 'todo', started: 'progress', completed: 'done', canceled: 'closed', duplicate: 'closed' };
const ZENDESK_STATUS = { new: 'todo', open: 'progress', pending: 'progress', hold: 'progress', solved: 'done', closed: 'done' };
// The kinds of Linear state, in its order, and those that are finished.
const LINEAR_TYPES = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled', 'duplicate'];
const LINEAR_FINISHED = ['completed', 'canceled', 'duplicate'];
// How far along a Linear state's type is, for sorting by status, finer than
// its group: 0 triage, 1 backlog, 2 to do, 3 started, 4 finished. Tickets
// from other trackers go by their group (tickets.js).
const LINEAR_STAGE = { triage: 0, backlog: 1, unstarted: 2, started: 3, completed: 4, canceled: 4, duplicate: 4 };
// Zendesk's statuses before solved: the ones an import can bring.
const ZENDESK_OPEN = ['new', 'open', 'pending', 'hold'];
const KEY = /^[A-Z][A-Z0-9_]{0,19}-[1-9]\d{0,8}$/;
const GITHUB = /^([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9._-]{1,100})#([1-9]\d{0,8})$/;
const NUMBER = /^#([1-9]\d{0,9})$/;
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Priorities in the dashboard's four, most pressing first, by each tracker's
// own names for them: Jira's Highest to Lowest and Blocker to Trivial,
// Zendesk's urgent to low, and GitHub labels such as P1 or priority: high.
// Linear numbers its own four, 1 for Urgent.
const PRIORITIES = ['urgent', 'high', 'normal', 'low'];
const PRIORITY_NAMES = {
  urgent: ['urgent', 'highest', 'blocker', 'critical', 'emergency', 'p0'],
  high: ['high', 'major', 'p1'],
  normal: ['normal', 'medium', 'p2'],
  low: ['low', 'lowest', 'minor', 'trivial', 'p3', 'p4'],
};

// The dashboard's priority for a tracker's name for one, or null: the whole
// name, without a "priority:" before it, else its first word that's one, so
// "P1 - High" is high.
function priorityOf(name) {
  const n = String(name || '')
    .toLowerCase()
    .replace(/^priority\s*[:/_-]?\s*/, '')
    .trim();
  const named = (word) => PRIORITIES.find((p) => PRIORITY_NAMES[p].includes(word));
  if (!n) return null;
  return named(n) || n.split(/[^a-z0-9]+/).map(named).find(Boolean) || null;
}

// A ticket's priority fields: the dashboard's priority, where there is one,
// and the tracker's own name for it.
const priorityFields = (priority, name) => ({ ...(priority ? { priority } : {}), ...(name ? { priorityName: String(name).slice(0, 60) } : {}) });

// A GitHub label's priority, if it says it's one: priority: high,
// high-priority or P1 - High, or urgent or critical alone. Other words, as in
// low-hanging fruit, aren't taken for one.
function labelPriorityOf(label) {
  const n = label.toLowerCase().trim();
  if (/^priority\b/.test(n) || /^p[0-4](?![a-z0-9])/.test(n)) return priorityOf(n);
  const m = n.match(/^([a-z]+)[\s_-]+priority$/);
  if (m) return priorityOf(m[1]);
  return n === 'urgent' || n === 'critical' ? 'urgent' : null;
}

// The most pressing priority among a GitHub issue's labels, by name.
function labelPriority(labels) {
  const names = (Array.isArray(labels) ? labels : []).map((l) => (typeof l === 'string' ? l : l?.name)).filter((s) => typeof s === 'string');
  const found = names.map((name) => ({ name, priority: labelPriorityOf(name) })).filter((x) => x.priority);
  found.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  return found.length ? priorityFields(found[0].priority, found[0].name) : {};
}

// The unfinished tickets that block one, where there are any: how many, as
// blockers, and the keys of up to ten, as blockedBy, where its tracker names
// them. GitHub only counts them.
const MAX_BLOCKERS = 10;
function blockerFields(keys, count = keys.length) {
  const named = keys.filter((k) => typeof k === 'string' && KEY.test(k)).slice(0, MAX_BLOCKERS);
  return count > 0 ? { blockers: count, ...(named.length ? { blockedBy: named } : {}) } : {};
}

// Jira's links where another issue blocks this one: on this one, the other
// is the inward issue, and the link reads "is blocked by" it.
const jiraBlockers = (links) =>
  (Array.isArray(links) ? links : [])
    .filter((l) => l?.inwardIssue && /\bblocked by\b/i.test(l.type?.inward || '') && l.inwardIssue.fields?.status?.statusCategory?.key !== 'done')
    .map((l) => l.inwardIssue.key);

// Linear's relations naming this issue: a "blocks" one is from the issue
// that blocks it.
const linearBlockers = (relations) =>
  (Array.isArray(relations?.nodes) ? relations.nodes : []).filter((r) => r?.type === 'blocks' && r.issue && !LINEAR_FINISHED.includes(r.issue.state?.type)).map((r) => r.issue.identifier);

const missing = { ok: false, missing: true };
const signInRefused = { ok: false, auth: true, error: 'It refused the sign-in. Check its token.' };
const answered = (name, status) => ({ ok: false, error: `${name} answered ${status}.` });

// A Jira Cloud description, from Atlassian Document Format to text much as
// Linear and GitHub give theirs: headings and paragraphs apart, lists as -
// and 1., links with their addresses, code in ``` and quotes with >. Images
// and attachments are left out.
function adfText(doc) {
  const inline = (nodes = []) =>
    nodes
      .map((n) => {
        if (n.type === 'text') {
          const href = n.marks?.find((m) => m.type === 'link')?.attrs?.href;
          return href && href !== n.text ? `${n.text} (${href})` : n.text || '';
        }
        if (n.type === 'hardBreak') return '\n';
        if (n.type === 'inlineCard') return n.attrs?.url || '';
        // Mentions, emoji, statuses and dates carry their text.
        return n.attrs?.text || n.attrs?.shortName || inline(n.content);
      })
      .join('');
  const blocks = (nodes = []) =>
    nodes.flatMap((n) => {
      if (n.type === 'paragraph' || n.type === 'heading') return [inline(n.content)];
      if (n.type === 'bulletList' || n.type === 'orderedList') {
        const items = (n.content || []).map((item, i) => {
          const mark = n.type === 'bulletList' ? '- ' : `${(n.attrs?.order || 1) + i}. `;
          return mark + blocks(item.content).join('\n').replace(/\n/g, `\n${' '.repeat(mark.length)}`);
        });
        return [items.join('\n')];
      }
      if (n.type === 'codeBlock') return [`\`\`\`\n${inline(n.content)}\n\`\`\``];
      if (n.type === 'blockquote') return [blocks(n.content).join('\n\n').replace(/^/gm, '> ')];
      if (n.type === 'rule') return ['---'];
      if (n.type === 'table') return [(n.content || []).map((row) => (row.content || []).map((cell) => blocks(cell.content).join(' ').replace(/\n/g, ' ')).join(' | ')).join('\n')];
      if (n.type === 'mediaSingle' || n.type === 'mediaGroup' || n.type === 'media') return [];
      // Panels, expands, layouts and anything newer: what's in them.
      return n.content?.some((c) => c.type === 'text') ? [inline(n.content)] : blocks(n.content);
    });
  return blocks(doc?.content)
    .filter((b) => b.trim())
    .join('\n\n');
}

// A ticket's description, as text: Jira Cloud's is a document, Data Center's
// and the others' are text already.
const asText = (value) => (value && typeof value === 'object' ? adfText(value) : typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').trim();

// A ticket as each tracker's API gives it, in the dashboard's terms: { key,
// title, status, category, assignee, url }, with its priority and
// priorityName where it has one, its blockers where it has any, and its
// description as text if asked for.
function jiraTicket(t, issue, description) {
  const f = issue.fields || {};
  return {
    key: issue.key,
    title: f.summary || '',
    status: f.status?.name || '',
    category: JIRA_CATEGORY[f.status?.statusCategory?.key] || 'progress',
    ...priorityFields(priorityOf(f.priority?.name), f.priority?.name),
    ...blockerFields(jiraBlockers(f.issuelinks)),
    assignee: f.assignee?.displayName || null,
    url: `${t.url}/browse/${issue.key}`,
    ...(description ? { description: asText(f.description) } : {}),
  };
}

// A Linear ticket also has its state's stage, and its place in the team's
// workflow, for sorting.
function linearTicket(issue, description) {
  const position = issue.state?.position;
  return {
    key: issue.identifier,
    title: issue.title || '',
    status: issue.state?.name || '',
    category: LINEAR_STATE[issue.state?.type] || 'progress',
    ...(Object.hasOwn(LINEAR_STAGE, issue.state?.type ?? '') ? { stage: LINEAR_STAGE[issue.state.type] } : {}),
    ...(Number.isFinite(position) ? { position } : {}),
    // 0 is No priority.
    ...priorityFields(PRIORITIES[issue.priority - 1], issue.priority >= 1 && issue.priority <= 4 ? issue.priorityLabel : null),
    ...blockerFields(linearBlockers(issue.inverseRelations)),
    assignee: issue.assignee?.name || null,
    url: typeof issue.url === 'string' && issue.url.startsWith('https://linear.app/') ? issue.url : null,
    ...(description ? { description: asText(issue.description) } : {}),
  };
}

// `repo` is owner/name. A pull request's number answers as an issue too.
function githubTicket(repo, d, description) {
  const pull = Boolean(d.pull_request);
  const done = pull ? Boolean(d.pull_request.merged_at) : d.state_reason !== 'not_planned';
  return {
    key: `${repo}#${d.number}`,
    title: d.title || '',
    status: d.state === 'open' ? 'Open' : pull ? (done ? 'Merged' : 'Closed') : done ? 'Closed' : 'Not planned',
    category: d.state === 'open' ? 'progress' : done ? 'done' : 'closed',
    ...labelPriority(d.labels),
    // Only the open issues that block it.
    ...blockerFields([], Number(d.issue_dependencies_summary?.blocked_by) || 0),
    assignee: d.assignee?.login || null,
    url: `https://github.com/${repo}/${pull ? 'pull' : 'issues'}/${d.number}`,
    pullRequest: pull,
    ...(description ? { description: asText(d.body) } : {}),
  };
}

function zendeskTicket(t, z, description) {
  return {
    key: `#${z.id}`,
    title: z.subject || '',
    status: capital(z.status || ''),
    category: ZENDESK_STATUS[z.status] || 'progress',
    ...priorityFields(priorityOf(z.priority), capital(z.priority || '')),
    assignee: null,
    url: `${t.url}/agent/tickets/${z.id}`,
    // Its first comment.
    ...(description ? { description: asText(z.description) } : {}),
  };
}

const zendeskAuth = (t) => (t.auth === 'oauth' ? `Bearer ${t.token}` : basic(`${t.email}/token`, t.token));
const GH_MISSING = "GitHub's command-line tool, gh, isn't installed. Get it from cli.github.com.";
const GH_SIGN_IN = "gh isn't signed in. Run gh auth login.";
const ghRefused = (stderr) => /HTTP 401|gh auth login|authentication/i.test(stderr || '');
const linearErrors = (r) => (r.data?.errors || []).map((e) => `${e.message || ''} ${e.extensions?.type || ''}`).join(' ');

async function readJira(t, key, { description = false } = {}) {
  if (!KEY.test(key)) return missing;
  const r = await jiraGet(t, `/issue/${encodeURIComponent(key)}?fields=summary,status,priority,assignee,issuelinks${description ? ',description' : ''}`);
  if (r.status === 404) return missing;
  if (refused(r.status)) return signInRefused;
  if (r.status !== 200 || !r.data?.key) return answered('Jira', r.status);
  return { ok: true, ticket: jiraTicket(t, r.data, description) };
}

const LINEAR_FIELDS = 'identifier title url state { name type position } priority priorityLabel assignee { name }';
// The issues that block one, asked for one issue at a time: for each of the
// 100 an import lists, it's more than Linear lets one query ask.
const LINEAR_BLOCKERS = 'inverseRelations(first: 50) { nodes { type issue { identifier state { type } } } }';

async function readLinear(t, key, { description = false } = {}) {
  if (!KEY.test(key)) return missing;
  const query = `query($id: String!) { issue(id: $id) { ${LINEAR_FIELDS} ${LINEAR_BLOCKERS}${description ? ' description' : ''} } }`;
  const r = await request(endpoints.linear, { method: 'POST', headers: { Authorization: t.token }, body: { query, variables: { id: key } } });
  const issue = r.data?.data?.issue;
  if (r.status === 200 && issue?.identifier) return { ok: true, ticket: linearTicket(issue, description) };
  const errors = linearErrors(r);
  if (refused(r.status) || /authenticat/i.test(errors)) return signInRefused;
  if (/not found/i.test(errors)) return missing;
  return answered('Linear', r.status);
}

async function readGitHub(key, { description = false } = {}) {
  const m = key.match(GITHUB);
  if (!m) return missing;
  const r = await gh(['api', `repos/${m[1]}/${m[2]}/issues/${m[3]}`]);
  if (r.missing) return { ok: false, error: GH_MISSING };
  if (!r.ok) {
    if (/HTTP (404|410)|Not Found/i.test(r.stderr || '')) return missing;
    if (ghRefused(r.stderr)) return { ok: false, auth: true, error: GH_SIGN_IN };
    return { ok: false, error: "gh couldn't read it." };
  }
  let d;
  try {
    d = JSON.parse(r.stdout);
  } catch {
    return { ok: false, error: "gh couldn't read it." };
  }
  return { ok: true, ticket: githubTicket(`${m[1]}/${m[2]}`, { ...d, number: m[3] }, description) };
}

async function readZendesk(t, key, { description = false } = {}) {
  const m = key.match(NUMBER);
  if (!m) return missing;
  const r = await request(`${t.url}/api/v2/tickets/${m[1]}.json`, { headers: { Authorization: zendeskAuth(t) } });
  if (r.status === 404) return missing;
  if (refused(r.status)) return signInRefused;
  const z = r.data?.ticket;
  if (r.status !== 200 || !z?.id) return answered('Zendesk', r.status);
  return { ok: true, ticket: zendeskTicket(t, z, description) };
}

// One ticket from one tracker: { ok: true, ticket: { key, title, status,
// category, assignee, url } }, with its description as text too if asked
// for; { ok: false, missing: true } when the tracker says there's no such
// ticket; else { ok: false, error }, with auth: true if the sign-in was
// refused. Nothing in an error comes from the token.
async function read(t, key, options = {}) {
  try {
    if (t.type === 'github') return await readGitHub(key, options);
    if (!t.token) return { ok: false, auth: true, error: 'Set its token first.' };
    if (t.type === 'jira') return await readJira(t, key, options);
    if (t.type === 'linear') return await readLinear(t, key, options);
    if (t.type === 'zendesk') return await readZendesk(t, key, options);
    return missing;
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it." };
  }
}

// ---- tickets assigned to you ------------------------------------------------------

// The most one search brings back, newest updated first.
const ASSIGNED_MAX = 100;

// Jira's own reason, such as a project key it doesn't have.
function jiraRefusal(r) {
  const reason = [...(r.data?.errorMessages || []), ...Object.values(r.data?.errors || {})].find((e) => typeof e === 'string');
  return reason ? { ok: false, error: `Jira answered ${r.status}: ${reason.slice(0, 200)}` } : answered('Jira', r.status);
}

async function assignedJira(t) {
  // Keys are letters, digits and _, so quoting them is safe, and keeps a key
  // such as IN from reading as JQL.
  const projects = t.prefixes.length ? ` AND project in (${t.prefixes.map((p) => `"${p}"`).join(', ')})` : '';
  // Status names are any text, so each is quoted, with JQL's escapes.
  const quote = (s) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const statuses = t.skipStatuses.length ? ` AND status not in (${t.skipStatuses.map(quote).join(', ')})` : '';
  const jql = `assignee = currentUser() AND statusCategory != Done${projects}${statuses} ORDER BY updated DESC`;
  // Cloud searches at /search/jql; Data Center, at /search.
  const r = await jiraCall(t, t.email ? '/search/jql' : '/search', { method: 'POST', body: { jql, fields: ['summary', 'status', 'priority', 'assignee'], maxResults: ASSIGNED_MAX } });
  if (refused(r.status)) return signInRefused;
  if (r.status !== 200 || !Array.isArray(r.data?.issues)) return jiraRefusal(r);
  return { ok: true, tickets: r.data.issues.filter((i) => KEY.test(i?.key || '')).map((i) => jiraTicket(t, i)) };
}

const LINEAR_ASSIGNED = `query($first: Int!, $filter: IssueFilter) { viewer { assignedIssues(first: $first, orderBy: updatedAt, filter: $filter) { nodes { ${LINEAR_FIELDS} } } } }`;

async function assignedLinear(t) {
  const state = { type: { nin: LINEAR_FINISHED }, ...(t.skipStatuses.length ? { name: { nin: t.skipStatuses } } : {}) };
  const filter = { state, ...(t.prefixes.length ? { team: { key: { in: t.prefixes } } } : {}) };
  const r = await request(endpoints.linear, { method: 'POST', headers: { Authorization: t.token }, body: { query: LINEAR_ASSIGNED, variables: { first: ASSIGNED_MAX, filter } } });
  const nodes = r.data?.data?.viewer?.assignedIssues?.nodes;
  if (r.status === 200 && Array.isArray(nodes)) return { ok: true, tickets: nodes.filter((i) => KEY.test(i?.identifier || '')).map((i) => linearTicket(i)) };
  if (refused(r.status) || /authenticat/i.test(linearErrors(r))) return signInRefused;
  return answered('Linear', r.status);
}

// Only what's needed of each issue, as the bodies could be large.
const GITHUB_ASSIGNED = '[.[] | select(.pull_request == null) | {number, title, state, state_reason, repo: .repository.full_name, assignee: {login: .assignee.login}, labels: [.labels[].name]}]';

async function assignedGitHub() {
  const r = await gh(['api', '-X', 'GET', 'issues', '-f', 'filter=assigned', '-f', 'state=open', '-f', 'sort=updated', '-f', `per_page=${ASSIGNED_MAX}`, '--jq', GITHUB_ASSIGNED]);
  if (r.missing) return { ok: false, error: GH_MISSING };
  if (!r.ok) return ghRefused(r.stderr) ? { ok: false, auth: true, error: GH_SIGN_IN } : { ok: false, error: "gh couldn't list them." };
  let list;
  try {
    list = JSON.parse(r.stdout);
  } catch {
    return { ok: false, error: "gh couldn't list them." };
  }
  // Keys are lower case, as links and branches give them.
  const tickets = (Array.isArray(list) ? list : [])
    .filter((d) => typeof d?.repo === 'string' && Number.isInteger(d.number) && !d.pull_request)
    .map((d) => githubTicket(d.repo.toLowerCase(), d))
    .filter((x) => GITHUB.test(x.key));
  return { ok: true, tickets };
}

async function assignedZendesk(t) {
  // Only Zendesk's own statuses are left out, so nothing else reaches the query.
  const skip = ZENDESK_OPEN.filter((s) => t.skipStatuses.includes(capital(s))).map((s) => ` -status:${s}`).join('');
  const query = encodeURIComponent(`type:ticket assignee:me status<solved${skip}`);
  const r = await request(`${t.url}/api/v2/search.json?query=${query}&sort_by=updated_at&sort_order=desc&per_page=${ASSIGNED_MAX}`, { headers: { Authorization: zendeskAuth(t) } });
  if (refused(r.status)) return signInRefused;
  if (r.status !== 200 || !Array.isArray(r.data?.results)) return answered('Zendesk', r.status);
  const tickets = r.data.results.filter((z) => Number.isInteger(z?.id) && (!z.result_type || z.result_type === 'ticket')).map((z) => zendeskTicket(t, z));
  return { ok: true, tickets };
}

// The tickets assigned to the tracker's signed-in user that aren't done or
// closed, newest updated first, without their descriptions: { ok: true,
// tickets: [{ key, title, status, category, assignee, url }] }, or { ok:
// false, error }, with auth: true if the sign-in was refused. A Jira or
// Linear tracker's key prefixes limit it to those projects or teams.
async function assigned(t) {
  try {
    if (t.type === 'github') return await assignedGitHub();
    if (!t.token) return { ok: false, auth: true, error: 'Set its token first.' };
    if (t.type === 'jira') return await assignedJira(t);
    if (t.type === 'linear') return await assignedLinear(t);
    if (t.type === 'zendesk') return await assignedZendesk(t);
    return { ok: false, error: ERRORS.type };
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it." };
  }
}

// The statuses an import could bring tickets in, so Settings can offer to
// leave some out: { ok: true, statuses: [{ name, category }] }, not done or
// closed, each name once, to do before in progress. Jira's are the site's;
// Linear's, its prefixes' teams', or every team's. Zendesk's are its own four.
// GitHub imports open issues, so it has none to offer.
//
// Linear's come a page at a time: a workspace with many teams has more than
// one page holds, and asking for every team with its states at once is more
// than Linear answers ("Query too complex").
const LINEAR_STATES = 'query($after: String, $filter: WorkflowStateFilter) { workflowStates(first: 250, after: $after, filter: $filter) { nodes { name type position } pageInfo { hasNextPage endCursor } } }';
// Pages of them asked for at most.
const LINEAR_STATE_PAGES = 20;

function byCategory(list) {
  const order = ['todo', 'progress'];
  const once = [...new Map(list.map((s) => [s.name, s])).values()];
  return once.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)).map(({ name, category }) => ({ name, category }));
}

async function statusesJira(t) {
  const r = await jiraGet(t, '/status');
  if (refused(r.status)) return signInRefused;
  if (r.status !== 200 || !Array.isArray(r.data)) return answered('Jira', r.status);
  const open = r.data.filter((s) => typeof s?.name === 'string' && s.name && s.statusCategory?.key !== 'done');
  return { ok: true, statuses: byCategory(open.map((s) => ({ name: s.name, category: JIRA_CATEGORY[s.statusCategory?.key] || 'progress' }))) };
}

async function statusesLinear(t) {
  const filter = t.prefixes.length ? { team: { key: { in: t.prefixes } } } : null;
  const nodes = [];
  let after = null;
  for (let page = 0; page < LINEAR_STATE_PAGES; page++) {
    const r = await request(endpoints.linear, { method: 'POST', headers: { Authorization: t.token }, body: { query: LINEAR_STATES, variables: { after, filter } } });
    const got = r.data?.data?.workflowStates;
    if (r.status !== 200 || !Array.isArray(got?.nodes)) {
      if (refused(r.status) || /authenticat/i.test(linearErrors(r))) return signInRefused;
      return answered('Linear', r.status);
    }
    nodes.push(...got.nodes);
    if (!got.pageInfo?.hasNextPage || !got.pageInfo.endCursor) break;
    after = got.pageInfo.endCursor;
  }
  const states = nodes
    .filter((s) => typeof s?.name === 'string' && s.name && LINEAR_TYPES.includes(s.type) && !LINEAR_FINISHED.includes(s.type))
    .sort((a, b) => LINEAR_TYPES.indexOf(a.type) - LINEAR_TYPES.indexOf(b.type) || a.position - b.position);
  return { ok: true, statuses: byCategory(states.map((s) => ({ name: s.name, category: LINEAR_STATE[s.type] }))) };
}

async function statuses(t) {
  try {
    if (t.type === 'github') return { ok: true, statuses: [] };
    if (t.type === 'zendesk') return { ok: true, statuses: ZENDESK_OPEN.map((s) => ({ name: capital(s), category: ZENDESK_STATUS[s] })) };
    if (!t.token) return { ok: false, auth: true, error: 'Set its token first.' };
    if (t.type === 'jira') return await statusesJira(t);
    if (t.type === 'linear') return await statusesLinear(t);
    return { ok: false, error: ERRORS.type };
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it." };
  }
}

// ---- writing back -----------------------------------------------------------------

// What a write answers when the tracker won't let it, or fails.
const cantWrite = { ok: false, error: 'It refused: check that its token can write.' };
const failed = (status) => (refused(status) ? cantWrite : { ok: false, error: `It answered ${status}.` });

// A comment for Jira Cloud, in Atlassian Document Format: its paragraphs,
// with line breaks and links kept.
function adf(text) {
  const inline = (paragraph) => {
    const nodes = [];
    paragraph.split('\n').forEach((line, i) => {
      if (i) nodes.push({ type: 'hardBreak' });
      let at = 0;
      for (const m of line.matchAll(/https?:\/\/[^\s<>]*[^\s<>.,;:!?'")\]]/g)) {
        if (m.index > at) nodes.push({ type: 'text', text: line.slice(at, m.index) });
        nodes.push({ type: 'text', text: m[0], marks: [{ type: 'link', attrs: { href: m[0] } }] });
        at = m.index + m[0].length;
      }
      if (at < line.length) nodes.push({ type: 'text', text: line.slice(at) });
    });
    return nodes;
  };
  const paragraphs = String(text).replace(/\r\n?/g, '\n').split(/\n{2,}/).filter((p) => p.trim());
  return { type: 'doc', version: 1, content: paragraphs.map((p) => ({ type: 'paragraph', content: inline(p.trim()) })) };
}

const LINEAR_DONE_STATES = 'query($id: String!) { issue(id: $id) { id team { states(filter: { type: { eq: "completed" } }) { nodes { id name position } } } } }';

async function linear(t, query, variables) {
  const r = await request(endpoints.linear, { method: 'POST', headers: { Authorization: t.token }, body: { query, variables } });
  const errors = (r.data?.errors || []).map((e) => e.message || '').join(' ');
  if (refused(r.status) || /authenticat|forbidden|permission/i.test(errors)) return { ...cantWrite, data: null };
  if (r.status !== 200 || errors) return { ok: false, error: errors ? `Linear: ${errors.slice(0, 200)}` : `It answered ${r.status}.`, data: null };
  return { ok: true, data: r.data.data };
}

// The ways to move a ticket to done: [{ id, name }]. Jira's are the
// transitions from its status into one that's done, which depend on its
// workflow; Linear's, its team's completed states. GitHub closes an issue as
// completed, and Zendesk solves a ticket.
async function doneMoves(t, key) {
  try {
    if (t.type === 'github') return { ok: true, moves: [{ id: 'completed', name: 'Close as completed' }] };
    if (t.type === 'zendesk') return { ok: true, moves: [{ id: 'solved', name: 'Solved' }] };
    if (!KEY.test(key)) return missing;
    if (t.type === 'jira') {
      const r = await jiraGet(t, `/issue/${encodeURIComponent(key)}/transitions`);
      if (r.status !== 200) return failed(r.status);
      const moves = (r.data?.transitions || []).filter((x) => x.to?.statusCategory?.key === 'done').map((x) => ({ id: String(x.id), name: x.name || x.to?.name || '' }));
      return { ok: true, moves };
    }
    if (t.type === 'linear') {
      const r = await linear(t, LINEAR_DONE_STATES, { id: key });
      if (!r.ok) return r;
      const nodes = r.data?.issue?.team?.states?.nodes || [];
      return { ok: true, moves: [...nodes].sort((a, b) => a.position - b.position).map((s) => ({ id: s.id, name: s.name })) };
    }
    return missing;
  } catch (err) {
    return { ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it." };
  }
}

// Comments on a ticket and moves it to done, as asked: { comment, publicReply,
// move }, where move is one of doneMoves()' IDs. Answers { ok, done }, where
// done lists what was done before anything failed: 'comment', 'move'.
async function write(t, key, { comment = null, publicReply = false, move = null } = {}) {
  const done = [];
  const fail = (r) => ({ ...r, done });
  try {
    if (t.type === 'github') {
      const m = key.match(GITHUB);
      if (!m) return fail(missing);
      const issue = `repos/${m[1]}/${m[2]}/issues/${m[3]}`;
      if (comment) {
        const r = await gh(['api', '-X', 'POST', `${issue}/comments`, '-f', `body=${comment}`]);
        if (!r.ok) return fail({ ok: false, error: r.missing ? "GitHub's command-line tool, gh, isn't installed. Get it from cli.github.com." : "gh couldn't post the comment." });
        done.push('comment');
      }
      if (move) {
        const r = await gh(['api', '-X', 'PATCH', issue, '-f', 'state=closed', '-f', 'state_reason=completed']);
        if (!r.ok) return fail({ ok: false, error: "gh couldn't close it." });
        done.push('move');
      }
      return { ok: true, done };
    }
    if (!t.token) return fail({ ok: false, auth: true, error: 'Set its token first.' });
    if (t.type === 'jira') {
      if (!KEY.test(key)) return fail(missing);
      const issue = `/issue/${encodeURIComponent(key)}`;
      if (comment) {
        // Cloud takes a document; Data Center, plain text.
        const r = await jiraCall(t, `${issue}/comment`, { method: 'POST', body: { body: t.email ? adf(comment) : comment } });
        if (r.status !== 201 && r.status !== 200) return fail(failed(r.status));
        done.push('comment');
      }
      if (move) {
        const r = await jiraCall(t, `${issue}/transitions`, { method: 'POST', body: { transition: { id: String(move) } } });
        if (r.status !== 204 && r.status !== 200) return fail(failed(r.status));
        done.push('move');
      }
      return { ok: true, done };
    }
    if (t.type === 'linear') {
      if (!KEY.test(key)) return fail(missing);
      const found = await linear(t, 'query($id: String!) { issue(id: $id) { id } }', { id: key });
      const issueId = found.data?.issue?.id;
      if (!found.ok || !issueId) return fail(found.ok ? missing : found);
      if (comment) {
        const r = await linear(t, 'mutation($input: CommentCreateInput!) { commentCreate(input: $input) { success } }', { input: { issueId, body: comment } });
        if (!r.ok || !r.data?.commentCreate?.success) return fail(r.ok ? { ok: false, error: "Linear didn't take the comment." } : r);
        done.push('comment');
      }
      if (move) {
        const r = await linear(t, 'mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }', { id: issueId, input: { stateId: String(move) } });
        if (!r.ok || !r.data?.issueUpdate?.success) return fail(r.ok ? { ok: false, error: "Linear didn't move it." } : r);
        done.push('move');
      }
      return { ok: true, done };
    }
    if (t.type === 'zendesk') {
      const m = key.match(NUMBER);
      if (!m) return fail(missing);
      // One request does both. A comment is an internal note unless it's a
      // public reply, which emails the requester, as solving does.
      const ticket = {};
      if (comment) ticket.comment = { body: comment, public: Boolean(publicReply) };
      if (move) ticket.status = 'solved';
      if (!Object.keys(ticket).length) return { ok: true, done };
      const r = await request(`${t.url}/api/v2/tickets/${m[1]}.json`, { method: 'PUT', headers: { Authorization: zendeskAuth(t) }, body: { ticket } });
      if (r.status !== 200) return fail(failed(r.status));
      if (comment) done.push('comment');
      if (move) done.push('move');
      return { ok: true, done };
    }
    return fail(missing);
  } catch (err) {
    return fail({ ok: false, error: err.name === 'TimeoutError' ? "It didn't answer in time." : "Couldn't reach it." });
  }
}

module.exports = { TYPES, PRIORITIES, priorityOf, clean, cleanList, forPage, save, remove, test, read, assigned, statuses, doneMoves, write, adf, endpoints, useGh };
