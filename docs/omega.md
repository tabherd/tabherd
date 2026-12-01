# Omega

*Spec, 2026-12-01. Phase 1, Zed in Tabherd, is built; see [Phases](#phases). Zed's source was read at main `9a1128236` (stable 1.30.2) on 2026-11-30; the line numbers below are from there.*

Omega is the Zed editor, built from Zed's own releases, with a few changes so that other programs can see and steer what its agent is doing. It's a separate app, run instead of Zed, with its own name, folders and updates. Tabherd supports Omega fully, and Zed as far as Zed allows.

## Why

Tabherd can show the threads of Zed's own agent (the Agent Panel) only in part, because Zed keeps what a thread is doing to itself:

- **Its threads are on disk, but not their state.** They're in `threads.db` (SQLite, each thread zstd-compressed JSON). Zed saves your prompt at once, but saves a reply only once that round's tools have finished, and never saves that a thread is waiting for tool approval (`crates/agent/src/agent.rs`, `crates/agent/src/thread.rs`).
- **Nothing outside Zed shows it.** Not `Zed.log` at its default level, the window's title, MCP servers, accessibility (off unless `ZED_EXPERIMENTAL_A11Y=1`), or the extension API, which has no agent interfaces. The nearest is Zed's request to keep the computer awake while a thread works, which it drops when a thread needs approval (`crates/acp_thread/src/acp_thread.rs:8045-8075`). That's a count rather than one per thread, and only macOS lets Tabherd read it without administrator rights.
- **Nothing outside Zed can steer a thread.** No link or command opens a given thread, sends it a prompt or cancels it. `zed://agent?prompt=` starts a new thread with the prompt typed in, unsent.
- **Upstream hasn't taken it.** Agent hooks have been asked for many times (discussions #57943, #51347, #56326, #34962, #62759, #66551 and #66184). Two pull requests were closed without being merged: #52729 (hooks on tool use) and #67285 (`agent.on_turn_complete_command`), the second apparently over Zed's contributor agreement.

## Tabherd's support

| | Zed | Omega |
|---|---|---|
| A card per thread: title, folder, model, last prompt and reply, tools | Yes, from `threads.db` | Yes |
| Working and Idle | Inferred, from `threads.db` and `Zed.log` | Exact |
| Needs you | macOS only, inferred from the keep-awake request | Exact, with the tool waiting |
| Go to window | The project's window (`zed <folder>`) | The thread itself |
| Catch up and Stop | No | Yes |
| History | Yes | Yes |
| Resume | No | Yes |

Claude Code and Codex can run inside either editor, through the Agent Client Protocol. Their own files already give their status: Claude's sessions are registered with `entrypoint: "sdk-ts"`, and Codex's carry the editor's name as their `originator`. Tabherd tags them with the editor they run in and offers Go to window, not Catch up or Stop, as it does for Copilot inside VS Code. Claude's registry stays `busy` after a turn when it's run this way, so Tabherd takes its status from the end of its transcript instead.

## What Omega changes

Three sets of changes, kept as patch files applied to a pinned Zed release, as [Zedless](https://github.com/zedless-editor/zedless) does, rather than as a long-running fork branch. What's Omega's stays easy to see, and easy to apply again to each new Zed release.

### 1. Its own name

So that Omega installs and runs beside Zed:

- **Name:** Omega. **Command:** `oth`.
- **Identifiers:** `io.github.tleeadams.Omega` as the macOS bundle and Linux app id, `tleeadams.Omega` for Windows notifications, and new installer GUIDs.
- **Links:** `omega://`, and `omega-cli://` for the command's own use.
- **Folders:** `APP_NAME = "Omega"` in `crates/paths/src/paths.rs:17-18`, whose comment says forks should change it. That moves the data, config and log folders, `Omega.log` and the Linux socket.
- **Running beside Zed:** another base port for the single-instance check on macOS (`mac_only_instance.rs:17-39`). The Windows lock and pipe names follow the identifiers.
- **Icons:** Omega's own. Not Zed's logo.
- **Where:** `crates/release_channel/src/lib.rs` (display name, app id, Windows identifier), `crates/paths/src/paths.rs`, `crates/zed/Cargo.toml:289-323` (macOS bundle and link scheme), `crates/zed/src/zed/open_listener.rs:158-195` and `crates/cli/src/main.rs:546, 874, 910, 1227` (the links and the app's paths, written out there), `install_cli_binary.rs:28`, `script/bundle-mac`, `script/bundle-windows.ps1:258-315` and `zed.iss`, `script/bundle-linux:178-254` and `zed.desktop.in`, `crates/explorer_command_injector/AppxManifest*.xml`, and the icons. Omega adds one branding module to `release_channel` for the rest to read, and one file for the bundle scripts, so a name is changed in one place.
- **Moving from Zed:** the first time it runs, Omega offers to copy Zed's settings, keymap and agent threads into its own folder. After that they're separate, and Omega never writes Zed's databases.
- **Zed's services stay:** sign-in, collaboration, hosted models, edit predictions and the extension store still use zed.dev. Telemetry is off by default (`telemetry.metrics` and `telemetry.diagnostics`), and crash reports aren't uploaded, since Omega doesn't set `ZED_MINIDUMP_ENDPOINT`. Zed could stop a fork using its services at any time. Your own API keys always work.
- **Credit:** About and the README say Omega is built from Zed, by Zed Industries, under the GPL, and keep Zed's notices.

### 2. Its own updates

- `get_release_asset` in `crates/auto_update/src/auto_update.rs` asks GitHub for Omega's latest release (`api.github.com/repos/tleeadams/omega/releases/latest`, or `/tags/v<version>`). It takes the version from the release's tag and the download from its file for this system and processor, and checks the download against the release's `.sha256` file. Zed's own check is only HTTPS.
- The install steps use Omega's names: the disk image's volume (`auto_update.rs:1206`), the Linux archive's folder (`:1164-1169`), and the Windows program names (`crates/auto_update_helper/src/updater.rs`).
- The release notes come from the GitHub release (`auto_update.rs:344-356`, `auto_update_ui.rs:109-110`).
- SSH remote development is off in the first release: the same function downloads the remote server, which Omega doesn't publish yet.

### 3. The agent

At the place where Zed takes and drops its keep-awake request for a thread (`acp_thread.rs:8045-8075`), which serves Zed's agent and the external ones alike, Omega also:

- **Writes each thread's state** to `<data folder>/agent-status/<thread id>.json`: `working`, `waiting` (with the tool and what it wants to do), `idle` or `cancelled`, with the time it changed, the agent, the folder, the title and Omega's process ID. Each file is replaced whole, and removed when its thread closes. It needs no setting: Tabherd just reads it.
- **Runs hooks,** set in `agent.hooks`: a command for any of `turn_started`, `approval_needed`, `tool_started`, `turn_ended` and `turn_cancelled`, given the same details as JSON on its standard input, as Claude Code's hooks are. A hook that fails or runs too long is logged and left behind; it never holds the agent up.
- **Opens a thread from a link:** `omega://agent/thread/<id>` brings its window forward with that thread open. Tabherd uses it for Go to window and Resume.
- **Takes a prompt or a cancel from the command line:** `oth agent send <thread id> <prompt>` and `oth agent cancel <thread id>`, through the channel `oth` already uses to talk to the running app. Tabherd uses them for Catch up and Stop.

The changes stay small and together, so each new Zed release takes them with little or no work.

## Releases

A public repository, `tleeadams/omega`, under GPL-3.0-or-later, as Zed's editor is. GitHub's standard runners are free for public repositories.

```
upstream.json        the Zed release Omega is built on
patches/             branding, updates, agent
script/              applies the patches, builds and packages
.github/workflows/   the daily check, CI and releases
```

- **Keeping up with Zed:** a workflow checks each day for a new stable Zed release. It applies the patches, builds, tests and publishes, with a checksum beside each file. If a patch doesn't apply or a test fails, it opens an issue and publishes nothing.
- **Builds:** macOS on Apple silicon (`.dmg`), Windows x64 (installer) and Linux x64 (`.tar.gz`), from Zed's own `script/bundle-mac`, `script/bundle-windows.ps1` and `script/bundle-linux` once they're renamed. Zed's workflows are generated by `cargo xtask workflows` for its own runners; Omega's run on GitHub's. Zed's nightly uploads, Slack, Sentry, its GitHub app and its compliance jobs are left out.
- **Build time:** Zed's 1.30.2 bundles took 14 to 33 minutes each on its 32-core runners, and its tests 10 to 12. Expect two to four times that on GitHub's standard runners.
- **Signing:** as Tabherd's. The macOS app is signed ad hoc until the Apple keys are set up, then signed and notarized (`script/bundle-mac` reads `MACOS_CERTIFICATE` and `APPLE_NOTARIZATION_KEY`). Windows waits on SignPath, as Tabherd does. Linux isn't signed.
- **Homebrew:** a cask in `tleeadams/tap`. The name `omega` is taken by a formula in Homebrew's own repository, but not in a tap of our own.

## In Tabherd

`lib/zed.js` reads both editors:

- **Omega:** each thread's state from its `agent-status` files, the rest from `threads.db` in Omega's folder. Its actions run `oth` and open `omega://` links.
- **Zed:** `threads.db`; `Zed.log`, whose `Received prompt request for session: <id>` and `Cancelling on session: <id>` lines are written straight away at Zed's default level; and, on macOS, the keep-awake request, through `pmset -g assertions`. A turn that's still going, while Zed holds no request, is waiting for approval: exact with one thread working, a guess with several.
- Reading `threads.db` needs `node:sqlite` and `zlib.zstdDecompressSync`: Node 22.15 or later, which the desktop app's Node 24 has. With an older Node, as with Antigravity, there are no cards for either editor.

## Decisions

Taken (2026-12-01):

1. **Name:** Omega, with `oth` for the command (`omegath` was also free).
2. **Folders:** Omega's own, with Zed's settings, keymap and threads copied in on its first run.
3. **Zed's services:** kept, with telemetry off by default.
4. **First release:** macOS on Apple silicon, Windows x64 and Linux x64, with SSH remote development off.

Open:

5. **Version numbers:** Zed's version with an Omega revision, in a form the updater orders correctly. A tag such as `v1.30.2-omega.1` reads as a prerelease of 1.30.2 under Semantic Versioning, so how the updater compares versions decides it.
6. **Signing in:** by default, Zed's sign-in is kept under the same keychain entry as Zed's, unless `credentials_url` is set (`crates/client/src/client.rs:101-109`). Share it with Zed, or give Omega its own.
7. **The name:** a trademark check for "Omega", which a watch maker holds. There are other programs called Omega already: OmegaT, omega-edit, jEdit Omega, and a terminal editor on crates.io.

## To check first

- That Zed's services work from a build with another name: sign-in, the extension store and hosted models.
- That Omega builds on GitHub's standard runners on each system, and how long and how much disk it takes.
- The updater end to end: an older Omega updating itself to a newer one from GitHub Releases on each system.
- For Zed's support: that `pmset -g assertions` shows Zed's request with its reason, "Agent thread in progress", and that a finished turn's last saved message has no tool calls.

## Phases

1. **Zed in Tabherd,** without Omega: the cards, History and Go to window, with the status Zed allows.
2. **Omega on macOS:** its name, its updates and its releases. An Omega that runs beside Zed and updates itself.
3. **The agent changes** in Omega, and Omega's full support in Tabherd.
4. **Windows and Linux builds,** then Omega's first public release.

Roughly a week for phase 1. One to two weeks for phase 2, mostly getting the builds right, and a week each for phases 3 and 4. After that, the daily workflow does most of the work, with the patches to fix when a Zed release changes the code they touch. Zedless shows the risk: it stopped keeping up with Zed in June 2026.
