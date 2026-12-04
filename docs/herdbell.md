# Herdbell

*2026-12-04. Tabherd reads Zed (see [Zed](../README.md#zed)) and Herdbell (see [Herdbell](../README.md#herdbell)). Reading Herdbell is Tabherd's half of phase 3 of Herdbell Editor's [plan](https://github.com/tabherd/herdbell-editor/blob/main/docs/plan.md); it was built against the format's draft, before any bell existed.*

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

Claude Code and Codex can run inside either editor, through the Agent Client Protocol. Their own files already give their status: Claude's sessions are registered with `entrypoint: "sdk-ts"`, and Codex's carry the editor's name as their `originator`. In Zed, Tabherd tags them with the editor they run in and offers Go to window, not Catch up or Stop, as it does for Copilot inside VS Code. Claude's registry stays `busy` after a turn when it's run this way, so Tabherd takes its status from the end of its transcript instead. Where a bell names their thread by the session's own ID, their card takes the bell's state and actions instead.

## How Tabherd reads them

- **Any bell:** `lib/herdbell.js` reads `~/.herdbell/status/<bell>/*.json` (or `$HERDBELL_HOME/status/`) for each snapshot, as Tabherd reads Claude's registry, and gives each thread there its state, and the actions its file offers. A file that doesn't parse, has a `herdbell` version Tabherd doesn't know, or whose `pid` isn't running, is left out, and fields Tabherd doesn't know are ignored.
- **States:** `working` is *Working*; `waiting` is *Needs you*, with the tool and its detail; `idle` is *Idle*, or *Needs you* with the error when `error` is set, as Zed's failed turns are; `cancelled` is *Idle*.
- **Actions:** Go to window opens the `open` link, and Catch up and Stop run the `send` and `cancel` commands, with the catch-up prompt as one more argument to `send`. Each is offered only if the file has it, and runs only when you ask, after the file is read again, while its process runs. A command runs directly with `execFile`, never through a shell. A link is opened only if it's a URL with a scheme and an address (`scheme://…`), never a file's path, a `file:` URL or a scheme that runs what it's given, through the system's own handler: `url.dll` on Windows, `open -u` on macOS and `xdg-open` on Linux.
- **Herdbell Editor:** each thread's state and actions from its status file, and the rest, its model, last prompt and reply, tools and History, from `threads.db` in Herdbell Editor's folder, read as Zed's is, by the same code given another folder. Its folder is Zed's under its own name: `~/Library/Application Support/Herdbell Editor` on macOS, `~/.local/share/herdbell-editor` (or `$XDG_DATA_HOME/herdbell-editor`) on Linux, and `%LOCALAPPDATA%\Herdbell Editor` on Windows.
- **Resume:** a thread's file is gone once it closes, so History keeps the last link its file gave, and the process that gave it. Resume opens that link only while that process still runs.
- **Zed:** `threads.db`; `Zed.log`, whose `Received prompt request for session: <id>` and `Cancelling on session: <id>` lines are written straight away at Zed's default level; and, on macOS, the keep-awake request, through `pmset -g assertions`. A turn that's still going, while Zed holds no request, is waiting for approval: exact with one thread working, a guess with several.
- Reading `threads.db` needs `node:sqlite` and `zlib.zstdDecompressSync`: Node 22.15 or later, which the desktop app's Node 24 has. With an older Node, as with Antigravity, there are no Zed cards, and Herdbell Editor's cards have only what their status files say.
