# Herdbell

*Plan, 2026-12-04. Tabherd reads Zed now (see [Zed](../README.md#zed)); it reads Herdbell from phase 3 of Herdbell Editor's [plan](https://github.com/tabherd/herdbell-editor/blob/main/docs/plan.md).*

[Herdbell](https://github.com/tabherd/herdbell) is a small format for saying what coding agents are doing. A program that runs agents, or a plugin inside one, called a bell, writes a status file for each of its threads, and says in it how to go to the thread, send it a prompt or stop it. Tabherd reads every bell's files, so it shows each thread exactly, whichever program runs it, with one reader for all of them.

The first bell is [Herdbell Editor](https://github.com/tabherd/herdbell-editor): the Zed editor, built from Zed's own releases, with the changes that make it a bell. It's a separate app, run instead of Zed, with its own name, folders and updates.

## Zed and Herdbell Editor

| | Zed | Herdbell Editor |
|---|---|---|
| A card per thread: title, folder, model, last prompt and reply, tools | Yes, from `threads.db` | Yes |
| Working and Idle | Inferred, from `threads.db` and `Zed.log` | Exact |
| Needs you | macOS only, inferred from the keep-awake request | Exact, with the tool waiting |
| Go to window | The project's window (`zed <folder>`) | The thread itself |
| Catch up and Stop | No | Yes |
| History | Yes | Yes |
| Resume | No | Yes |

Claude Code and Codex can run inside either editor, through the Agent Client Protocol. Their own files already give their status: Claude's sessions are registered with `entrypoint: "sdk-ts"`, and Codex's carry the editor's name as their `originator`. Tabherd tags them with the editor they run in and offers Go to window, not Catch up or Stop, as it does for Copilot inside VS Code. Claude's registry stays `busy` after a turn when it's run this way, so Tabherd takes its status from the end of its transcript instead.

## How Tabherd reads them

- **Any bell:** `lib/herdbell.js` watches `~/.herdbell/status/` (or `$HERDBELL_HOME/status/`) and gives each thread there its state, and the actions its file offers: Go to window and Resume open its `open` link, and Catch up and Stop run its `send` and `cancel` commands, directly, never through a shell. A file whose process isn't running is left out.
- **Herdbell Editor:** each thread's state and actions from its status file, and the rest, its model, last prompt and reply, tools and History, from `threads.db` in Herdbell Editor's folder, read as Zed's is.
- **Zed:** `threads.db`; `Zed.log`, whose `Received prompt request for session: <id>` and `Cancelling on session: <id>` lines are written straight away at Zed's default level; and, on macOS, the keep-awake request, through `pmset -g assertions`. A turn that's still going, while Zed holds no request, is waiting for approval: exact with one thread working, a guess with several.
- Reading `threads.db` needs `node:sqlite` and `zlib.zstdDecompressSync`: Node 22.15 or later, which the desktop app's Node 24 has. With an older Node, as with Antigravity, there are no cards for either editor.
