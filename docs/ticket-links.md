# Ticket links

*Spec, 2026-11-25, revised with the owner's answers. All three phases are built: trackers and encrypted settings, links, and writing back on Complete; see [Phases](#phases). A to-do from a ticket, from [Later](#later), is built too (2026-11-26), and so is [importing to-dos](#importing-to-dos) (2026-12-04).*

A session's card shows the tickets it's working on, from Jira, Linear, GitHub Issues and Zendesk, as chips with each ticket's status that open it. Several systems can be connected at once. Completing a session can then comment on its tickets and move them to done, after asking.

## Why

The work a session does usually belongs to a ticket somewhere. Today a card can show the pull requests Claude Code opened, but not the ticket behind them. Linking them means:

- You can see which ticket each card is for, and its status, and open it in one click.
- A card for a ticket that's already done, or a session still open on a solved support ticket, stands out.
- Complete can close the loop: a comment with what the session did and its pull requests, and the ticket moved along, without switching to the tracker.

## Trackers

A tracker is one system at one address, signed in. There can be several, of the same type or different ones, such as two Jira sites, a Linear workspace and a Zendesk.

| Type | Address | Sign-in |
|---|---|---|
| **Jira** | The site, such as `https://example.atlassian.net` | Email and API token |
| **Linear** | None needed | Personal API key |
| **GitHub Issues** | None needed | `gh`'s own sign-in; no token is stored |
| **Zendesk** | The subdomain, such as `https://example.zendesk.com` | Email and API token, or an OAuth access token |

Each tracker can also list **key prefixes**, such as `ABC` and `OPS`. They're optional: with them, only keys with those prefixes are looked up there; without, any key is tried. The same prefix can be in more than one tracker.

A ticket is only linked if its tracker says it exists: no ticket, no connection. So every tracker needs its sign-in from the start, and every chip has the ticket's title and status.

## Settings and secrets

**Settings → Tickets** manages the trackers: add one, edit it, **Test** it, which signs in and says as whom ("Connected as *name*"), and remove it.

What's saved is encrypted in `~/.tabherd/settings.json`, as `enc:v1:…` values (AES-256-GCM):

- **Encrypted:** every tracker, with its address, email, prefixes and token. The keys Tabherd already keeps are encrypted too: LocalAI's API key and LM Studio's token. The plain settings, such as card size or the ComfyUI address, stay readable.
- **The encryption key** is 32 random bytes that the operating system keeps for the signed-in user:
  - **Windows:** protected with DPAPI for the current user, in `~/.tabherd/secret.key`. Only that Windows user, on that computer, can unlock it.
  - **macOS:** an item in the login Keychain, written through `security`, with the key passed on its input so it never shows in a process list.
  - **Linux:** the Secret Service (GNOME Keyring, KWallet) through `secret-tool`. Without one, as on a server or in WSL, it's kept in `~/.tabherd/secret.key`, readable only by you, and Settings says that file's permissions are all that protects it.
- **Moving computers:** a `settings.json` copied to another computer, or another user, can't be read there. Tabherd treats those settings as unset, and Settings asks for them again.
- **Existing plain values** are encrypted the first time the server starts with this version.
- **The page never gets a token:** a token shows as *Set*, with **Replace** and **Clear**. Trackers' addresses and emails, needed to edit them, come from a route that needs the page's per-run token, as session actions do.

## Where a session's tickets come from

1. **Its branch.** A key anywhere in the branch name, in any case, since Linear's own branch names are lower case (`eng-42-fix-login` → `ENG-42`). For GitHub, a branch whose last part starts with a number and a word, as GitHub names a branch made from an issue (`123-fix-login` → issue 123 of the session's repository), when the repository's `origin` is on GitHub.
2. **Links in its prompts.** Ticket links in what you typed: `/browse/ABC-123` on a Jira site, `linear.app/<workspace>/issue/ENG-42/…`, `github.com/<owner>/<repo>/issues/123`, and `/agent/tickets/1234` on a Zendesk subdomain.
3. **Claims.** A line starting with `Claim:`, in a prompt you send or a reply from the session:
   - `Claim: ABC-123`, or several: `Claim: ABC-123, ENG-42`
   - `Claim: Linear ENG-42`: a tracker's name or type first, when the key could be in more than one
   - `Claim: owner/repo#12`, `Claim: #12` (the session's repository), `Claim: Zendesk 4567`, or a link
   - `Unclaim: ABC-123` takes one off.

   Claims in replies mean a session that creates an issue, through `gh issue create` or a Jira or Linear tool, can claim it, so it's linked once it exists. Bare keys elsewhere in prompts and replies aren't picked up, since a passing mention ("like ABC-12 did") isn't the session's ticket.
4. **By hand.** A **+ Ticket** chip on the card takes a pasted link or key, as a claim does.
5. **From its to-do.** A to-do can have tickets, added the same way in its dialog. Starting it passes them to the session, as its group is passed on today.

Each one is looked up. One that doesn't exist isn't linked. A key without a tracker named is looked up in every tracker it could be in, and linked in each that has it. A chip can be taken off with its ✕, and stays off for that session.

## What shows

- **Card:** a row of chips under the folder, beside the pull request links: `ABC-123 · In progress`, with a dot in the status's colour and the ticket's priority as bars (or a red ! for Urgent). Hovering shows the title, the priority as the tracker names it, and the assignee, and clicking opens the ticket. Then **+ Ticket**.
- **History:** the same chips on each closed session, as they were when it closed. History's filter finds sessions by ticket key.
- **To-do order** (built 2026-12-04, from the owner's answers): to-dos are sorted by their tickets' status unless Settings → Appearance says *Oldest first*, kept in the browser. To-dos without a ticket come first, then those whose ticket is in progress, to do, done and closed. Within each group, furthest along first: a Linear ticket by its state's type (started, unstarted, backlog, triage) and its `position` in the team's workflow, other trackers' by their group; then by status name, so the same statuses sit together, then oldest first. A to-do with several tickets goes by its least finished one. The server ranks each to-do (`tickets.rank`), and the page compares the ranks.
- **To-do cards and dialog:** their chips, and a field to add one. Pasting a ticket's link or key as a new to-do's title fills in the title from the ticket, puts its description in the notes if they're empty, and adds the ticket to the to-do's tickets. Only what looks like one ticket is looked up: a ticket link, `ABC-123` or `owner/repo#12`.

Statuses fall into the dashboard's own groups:

| | To do | In progress | Done | Closed, not done |
|---|---|---|---|---|
| **Jira** (status category) | `new` | `indeterminate` | `done` | |
| **Linear** (state type) | `triage`, `backlog`, `unstarted` | `started` | `completed` | `canceled` |
| **GitHub** | | `open` | `closed`, reason `completed` | `closed`, reason `not_planned` |
| **Zendesk** | `new` | `open`, `pending`, `hold` | `solved`, `closed` | |

**Card groups** can go by ticket (built 2026-12-08). A group in Settings → Groups can list trackers, key prefixes such as `OPS`, and GitHub repositories as `owner/repo`. A session or to-do with a linked ticket from one of them is in that group, ahead of its folder and behind a group set by hand, so a tracker's imported to-dos can have a group of their own. Its first ticket that matches decides, with a prefix or repository ahead of a whole tracker. The group button says which ticket it was, and removing a tracker takes it out of the groups.

**Priorities** (built 2026-12-08, from the owner's answers) go into the dashboard's four, most pressing first, as `priority` on the ticket, with the tracker's own name as `priorityName`:

| | Urgent | High | Normal | Low |
| --- | --- | --- | --- | --- |
| **Jira** (`priority.name`) | Highest, Blocker, Critical | High, Major | Medium | Low, Lowest, Minor, Trivial |
| **Linear** (`priority`) | 1 | 2 | 3 | 4 |
| **GitHub** (a label) | P0, urgent, critical | P1, priority: high, high-priority | P2, priority: medium | P3, P4, priority: low |
| **Zendesk** (`priority`) | urgent | high | normal | low |

A name that isn't one of these is matched by its first word that is, so Jira's *P1 - High* is High; anything else, and Linear's 0, is no priority. A GitHub label counts only if it says it's a priority (starts with `priority` or `P0`–`P4`, ends in `priority`, or is `urgent` or `critical`), so *low-hanging fruit* isn't Low; with several, the most pressing wins. The third level is called *Normal*, not Medium, as Zendesk has it: Spanish needs *Media* for a priority but *Mediano* for the card size, and the page translates by the English text.

A to-do's **Priority** field sets one by hand (`priority` in todos.json, null to leave it to its tickets), which wins over its tickets' and goes onto its session's card with the to-do. A card's priority is that, or else its most pressing ticket's, and shows at the top of the card, in the text's colour when set by hand, with the ticket it came from named on hover otherwise (2026-12-09, from the owner's answer; before, only one set by hand showed there). **To-do order** gains *By priority*: by priority, none last, then by `tickets.rank`, then oldest first. Urgent to-dos come first in every order (2026-12-09, from the owner's answer), so *By ticket status* and *Oldest first* sort the rest after them (`compareTodos`). **Filters** gain `priorities` (Urgent, High, Normal, Low, or none), an empty list matching any, so filters saved before need no upgrade. A tracker's `minPriority` (*Import from this priority up*, empty for any) leaves less pressing tickets, and those with none, out of an import, unseen, and hides imported to-dos not yet started whose ticket has dropped below it, unless the to-do's priority was set by hand. It's applied to what the search lists, not in the search, so it works the same for all four.

**Blocked** (built 2026-12-09, from the owner's answers: both blocking links and statuses chosen per tracker; a tag at the top of the card, and a mark on the chip). A ticket that isn't done or closed is blocked, waiting on others, while:

- **An unfinished ticket blocks it,** as each tracker links them. The reader gives the ticket `blockers`, how many, and `blockedBy`, the keys of up to ten:
  - **Jira:** its `issuelinks`, asked for with its other fields. A link whose `inwardIssue` is set reads, on this issue, as the link type's `inward` text, so one whose `inward` says "blocked by" is from an issue that blocks it. Blockers in the *done* category don't count.
  - **Linear:** `inverseRelations(first: 50) { nodes { type issue { identifier state { type } } } }`, read with the ticket. A relation of type `blocks` naming this issue is from the issue that blocks it; one completed, cancelled or a duplicate doesn't count. It's asked for one ticket at a time: on all 100 an import lists, it's more than one Linear query may ask, and an import reads each new ticket on its own anyway.
  - **GitHub:** `issue_dependencies_summary.blocked_by`, the count of open issues blocking it (`total_blocked_by` counts closed ones too). Only counted, so the chip says how many, not which.
  - **Zendesk** has no links between tickets.
- **Or it's in a status ticked as blocked:** each Jira, Linear and Zendesk tracker's dialog has *Blocked in these statuses*, from the same list as *Import from these statuses*, with none ticked at first, except Zendesk's *Pending* (waiting on the requester) and *Hold* (on a third party). They're kept as the ticked ones, in the tracker's `blockedStatuses`, so a new status isn't blocked until it's ticked. A tracker saved before has none, or Zendesk's two.

Which it is is worked out as each chip is made (`blocked: true` on it), so ticking a status shows at once, with nothing looked up again. A card with a blocked ticket says **Blocked** at the top, beside its priority; hovering says which tickets, and why. The chip has a no-entry mark, a white bar on red, a shape unlike the status dots and Urgent's !.

**Filters** can pick cards by these groups, or *No ticket* (built 2026-11-26). To-dos written by hand, saved with no ticket, have nothing for a ticket choice to go by, so they show under a filter only when it ticks *Manual to-dos* (filters.json version 4, PR #102); *Show to-dos* shows those with tickets, by their tickets. A to-do with a ticket not yet looked up isn't written by hand, and goes by its tickets. A card with several tickets goes by its least finished one, closed counting as finished, so it's done only once every ticket is done or closed. **Ticket done**, which picks done and closed, is one of the usual filters, and was added once to filters saved before it. **Waiting on others** (2026-12-09, at the owner's request) is a row of its own: *Blocked*, a card with any blocked ticket, whatever its status, or *Not blocked*, any other, including one with no ticket. It's a row apart from the tickets' statuses so it can narrow them: the owner made a "ToDo - Unblocked" filter, which is Todo's choices with *Not blocked*. Like the tickets' statuses, it doesn't apply to to-dos written by hand. Saved as `blocked`, empty for either, as filters saved before have it. **Blocked** is also one of the usual filters, after Ticket done, with *Show to-dos* on and *Manual to-dos* off, since a to-do written by hand has no ticket; it's added once to filters saved before it (filters.json version 5), if there's room and none is called Blocked. A filter that picks tickets shows once there's a tracker.

## Reading a ticket

- **Jira:** `GET <site>/rest/api/3/issue/<key>?fields=summary,status,assignee`, with Basic authorization from the email and API token. A *scoped* API token is refused at the site's own address. It has to go through `https://api.atlassian.com/ex/jira/<cloudId>/rest/api/3/…`, with the cloud ID read once from `<site>/_edge/tenant_info`. Tabherd tries the site first and falls back to that address if refused. **Test** reads `/rest/api/3/myself`.
- **Linear:** `POST https://api.linear.app/graphql` with the key as `Authorization: <key>`, no "Bearer". The query is `issue(id: "ENG-42") { identifier title url state { name type } assignee { name } }`. **Test** reads `viewer { name }`.
- **GitHub:** `gh api repos/<owner>/<repo>/issues/<n>`. A pull request number answers too, and is shown as a pull request. **Test** runs `gh api user`.
- **Zendesk:** `GET <subdomain>/api/v2/tickets/<id>.json`. With an API token, Basic authorization from `<email>/token:<token>`; with an OAuth access token, `Bearer`. Zendesk has deprecated API tokens in favour of OAuth, with removal reported for 2027-04-30, so both are taken. **Test** reads `/api/v2/users/me.json`.

For a to-do from a ticket, the description is asked for too: Jira's `description` field, which Cloud gives in Atlassian Document Format and Tabherd turns into text (headings and paragraphs, lists, links with their addresses, code and quotes, leaving out images); Linear's `description` and GitHub's `body`, in Markdown; and Zendesk's `description`, the ticket's first comment. That read isn't cached, and only the ticket's status is kept from it.

Reads are cached for five minutes per ticket, and a ticket found not to exist for an hour. Only tickets on cards that are shown, or in History while it's open, are read, at most four at a time. A tracker that refuses its sign-in, or can't be reached, says so in Settings → Tickets; its tickets keep their last known status until it answers again.

## Writing back on Complete

For a session with tickets whose tracker can write, **Complete** opens a dialog in place of its second click. For each ticket:

- **Comment**, unticked at first, with the text to post, which you can edit:
  > Done in a Claude Code session (*session name*): *its recap, or its last reply*.
  >
  > Pull requests: *its pull request links*.
- **Move to done**, unticked at first:
  - **Jira:** the transitions into a status in the *done* category, read from `GET …/issue/<key>/transitions`. One is chosen for you if there's only one; otherwise you pick. Sent with `POST …/issue/<key>/transitions`.
  - **Linear:** the team's first state of type `completed`, set with `issueUpdate`.
  - **GitHub:** close as completed (`state=closed`, `state_reason=completed`).
  - **Zendesk:** set to *Solved*. This emails the requester, and the dialog says so.
- **Zendesk comments** are internal notes (`"public": false`) unless *Public reply* is ticked, since a public reply emails the customer.

Your ticks are remembered for each tracker, and the dialog still opens every time. **Complete** posts each ticked change, then closes the session. If one fails, the dialog stays open with the error, and **Complete anyway** closes the session without it. A session with no tickets, or none it can write to, keeps the two-click Complete.

How each writes:

- **Jira:** `POST …/issue/<key>/comment`, the text in Atlassian Document Format, with links as links.
- **Linear:** `commentCreate(input: { issueId, body })`, in Markdown.
- **GitHub:** `gh api -X POST repos/<owner>/<repo>/issues/<n>/comments -f body=…`.
- **Zendesk:** `PUT …/tickets/<id>.json` with `{ "ticket": { "comment": { "body": …, "public": false } } }`, plus `"status": "solved"` if ticked.

## Importing to-dos

*Spec, 2026-12-04, from the owner's answers.*

Each tracker can import to-dos: every ticket assigned to you that isn't done becomes a to-do, once. New tickets keep coming in. A ticket that's already been imported is never imported again, so its to-do is never changed or brought back.

- **Opt-in per tracker,** for all four types. The tracker's dialog has **Import to-dos**, off at first, and **Start in**, the folder its to-dos start in. Left empty, they start where other to-dos do: Settings → To-dos → Start in. A folder that's gone by the time a ticket is imported is left out, so the to-do starts there too.
- **What's imported:** the tickets assigned to the tracker's signed-in user that aren't done or closed, the 100 most recently updated. A Jira or Linear tracker's key prefixes limit it to those projects or teams.
  - **Jira:** `assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC`, with `AND project in ("ABC", "OPS")` for its prefixes. Cloud's search is `POST /rest/api/3/search/jql`; Data Center's, `POST /rest/api/2/search`.
  - **Linear:** `viewer { assignedIssues(first: 100, orderBy: updatedAt, filter: …) }`, filtered to states whose type isn't `completed`, `canceled` or `duplicate`, and to its prefixes' teams.
  - **GitHub:** `gh api -X GET issues -f filter=assigned -f state=open -f sort=updated`: the open issues assigned to you in every repository you can see. Pull requests are left out.
  - **Zendesk:** `GET /api/v2/search.json?query=type:ticket assignee:me status<solved`, newest updated first.
- **When:** as the server starts, then every few minutes: 5 unless Settings → Tickets says otherwise, from 1 to 1440. **Import now** in Settings → Tickets imports at once, and so does saving a tracker with Import on.
- **The first import** brings in every open ticket assigned to you, up to 100 per tracker. Later ones bring in only the tickets it hasn't seen.
- **Each new ticket** is read with its description, as pasting its key into **+ To-do** does: the ticket's title, its description as the notes, the ticket in its Tickets, and the tracker's Start in as its folder. They're added oldest first, so the newest is last, as to-dos are shown.
- **Never twice.** Each tracker's imported tickets are kept in `~/.tabherd/imported.json`. A to-do that's edited, started, finished or deleted isn't made again or changed. To have one back, paste its key into **+ To-do**. Removing a tracker forgets what it imported; editing it doesn't.
- **Already a to-do.** A ticket that a to-do already has in its Tickets, imported or not, isn't imported, and counts as seen. A ticket on a running session's card, or in History, is still imported.
- **Done before it's started** (revised 2026-12-04): an imported to-do that hasn't been started, whose ticket is then done or closed, is taken off at the next import; it isn't needed once the work's done. A to-do counts as imported when its one ticket is one a tracker imported, as the import gave it. One that's been started, or made by hand, stays, and so does one whose ticket is given to someone else; its chip shows the ticket's status.
- **Choosing statuses** (added 2026-12-04, at the owner's request: "lists all possible options and allow the user to deselect ones they don't want to import"). With Import on, editing a saved tracker asks it for the statuses an import could bring tickets in from (`POST /api/tickets/trackers/statuses`, `trackers.statuses()`), and shows each with a checkbox, all ticked at first.
  - **Kept as the unticked ones,** in the tracker's `skipStatuses` (status names, at most 200, saved encrypted with the tracker). A status the tracker gains later is therefore imported until it's unticked. A name that's left out but no longer listed is kept.
  - **The search leaves them out,** so an unticked ticket is never listed. Jira adds `AND status not in ("…")`, each name quoted with JQL's escapes. Linear adds `name: { nin: […] }` to its state filter. Zendesk adds `-status:…`, for its own four statuses only.
  - **Never seen, so not lost:** a ticket left out isn't recorded in imported.json, so it's imported once it moves to a ticked status.
  - **What's listed:** Linear lists the states of its prefixes' teams (or every team), not completed, cancelled or duplicate, by name once each, in Linear's order. They're read from `workflowStates` a page of 250 at a time: the owner's workspace has 88 teams and over 1,000 states, and asking for teams with their states in one query is "Query too complex". Jira lists the site's statuses (`GET …/status`), not in the Done category, by name once each, to do first. Zendesk lists New, Open, Pending and Hold. GitHub imports open issues only, so it has none.
  - **To-dos already imported are hidden** (2026-12-04; the owner had also asked, separately, to exclude statuses by hiding their to-dos rather than deleting them). An imported to-do that hasn't been started, whose ticket is now in an unticked status, is left out of the dashboard. It counts as imported as under *Done before it's started*. Its ticket is still looked up, so it shows again once the ticket moves to a ticked status, or the status is ticked again. Nothing is removed by unticking, and a to-do made by hand, or started, always shows.
  - **A priority to import from** (added 2026-12-08): *Import from this priority up* in the same dialog, for all four types. See *Priorities*, under What shows.
  - **Changing them keeps what's been looked up.** Saving a tracker forgets the tickets it read only when its sign-in changes (address, email, sign-in kind or token), so ticking or unticking a status doesn't make every chip look its ticket up again.
- **Limits:** to-dos still stop at 200. An import that reaches that stops, and says so.
- **What it says:** each importing tracker's row in Settings → Tickets says when it last imported and how many to-dos that added, or what went wrong.

## Security and privacy

- **Requests go only to configured trackers:** their addresses, `api.atlassian.com` for a scoped Jira token, `api.linear.app`, and GitHub through `gh`. A link found in a session is only read for its key. It's never fetched, so text in a session can't make the server call an address of its choosing.
- **What leaves the computer:** to read, a ticket's key or number, to the trackers that could hold it. To write, only the text and change shown in the dialog, after you click Complete. Nothing is written to a tracker without that. Importing only reads: it asks for your assigned tickets, and each new one's description.
- **An import's folder** is a setting, as To-dos' Start in is, saved with its tracker and checked to be a folder on this computer when it's saved. Nothing a tracker sends chooses a folder.
- **Secrets:** encrypted at rest as above, never sent to the page, never written to logs or error messages. Settings → Tickets says what each sign-in needs:
  - **Jira:** read access, plus write to comment and move tickets. As token scopes, that's `read:jira-work` and `write:jira-work`.
  - **Linear:** a key with read, or read and write.
  - **Zendesk:** an agent's sign-in.
  - **GitHub:** `gh`'s, with `repo` scope for private repositories.
- **The server's routes for tickets** need the page's per-run token.

## Testing

- **Finding tickets:** unit tests for branch names in every form above, links, claims (several per line, a tracker named, `Unclaim:`), case, a key in two trackers, a `123-…` branch outside GitHub, and text that must not match (`UTF-8`, `v1-2`, a claim in the middle of a line).
- **Encryption:** a round trip; a value encrypted under another key reading as unset; plain values encrypted on first start. On Windows, DPAPI is also tested in CI, on the Windows runner.
- **Each tracker:** a stand-in server answering as its API's documentation says, as `test/apps.test.js` has for LocalAI. It covers reads, Test, a refused sign-in, a missing ticket, Jira's scoped-token fallback, and the writes, checking exactly what's sent, and the searches for assigned tickets.
- **Importing:** the first import brings in every ticket listed, and later ones only new ones; a deleted or edited to-do isn't made again; a ticket a to-do has isn't imported; the tracker's folder; a tracker with Import off isn't asked; a failure, and the 200 to-do limit.
- **The page:** headless Edge for Settings → Tickets, the chips, **+ Ticket**, History and the Complete dialog.
- **Real accounts:** the owner tries each tracker. Tokens are entered in Settings by the owner, never pasted into a chat or committed.

## Phases

Each is one pull request:

1. **Trackers and encrypted settings:** the encryption, with LocalAI's and LM Studio's keys moved into it, and Settings → Tickets with **Test**.
2. **Links:** finding, claiming and looking up tickets, **+ Ticket**, and chips with status on cards, to-dos and History, stored in `tickets.json`.
3. **Writing back:** the Complete dialog, comments and moving to done.

## Later

- **Create a ticket** from **+ Ticket**, in a tracker you choose, from the session's title and recap.
- Comment on a ticket from a card at any time, not only on Complete.
- Other trackers: Azure DevOps, GitLab issues, Shortcut, YouTrack, Freshdesk, ServiceNow. Each is a reader and a writer behind the same tracker interface.
- Zendesk OAuth sign-in from Settings, rather than pasting a token made in Zendesk's Admin Center.

## Owner's decisions

1. **Bare keys in prompts aren't picked up.** A `Claim:` line links a ticket explicitly, in prompts and replies, with a tracker named when several are connected.
2. **No existing ticket, no connection.** Every ticket is looked up before it's linked. A session can create the ticket, and claim it.
3. **The comment's wording** is as above for now.
4. **Zendesk comments are internal notes** unless *Public reply* is ticked.
5. **Secrets, sign-ins and addresses** are managed in Settings and encrypted in the JSON.
6. **Importing to-dos** is opt-in per tracker, for all four types, and takes the tickets assigned to you that aren't done. The first import takes all of them.
7. **It imports every 5 minutes** unless Settings says otherwise, and with **Import now**.
8. **An imported ticket is never imported again,** even once its to-do is deleted. Only a to-do that already has the ticket stops it being imported, not a session.
9. **A to-do whose ticket is reassigned** is left as it is. One whose ticket is done is taken off, if it was imported and hasn't been started (revised 2026-12-04).
10. **Each tracker can have its own Start in** for its to-dos.
11. **Statuses can be left out per tracker,** unticked from its own list. Their tickets aren't imported, and imported to-dos not yet started whose ticket is in one are hidden until it moves to a ticked status.
12. **To-dos are sorted by their tickets' status,** furthest along first, those without a ticket on top; Appearance can switch back to oldest first.
13. **A ticket waiting on others is Blocked,** both when an unfinished ticket blocks it and when it's in a status ticked per tracker. Its card says so at the top, and its chip has a mark.
14. **Start asks a new session the to-do, or resumes its ticket's session** (2026-12-10): a to-do's title, notes and tickets' links are the new session's first prompt, sent at once. When a closed session in History had one of its tickets, Start resumes the last such session instead, without a prompt, and the to-do joins it.

## To check first

- That Linear's `issue(id:)` takes an identifier such as `ENG-42`, through the schema's introspection.
- Jira's scoped-token fallback, against a real site.
- How a Zendesk account with API tokens turned off answers, so Settings can say to use OAuth.
- That `security` and `secret-tool` work from the desktop app's bundled Node as they do from a terminal.
