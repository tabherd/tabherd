<p align="center"><img src="public/icons/tabherd-128.png" width="96" height="96" alt="Tabherd"></p>

# Tabherd

**A dashboard for your coding agents.** Tabherd lists every [Claude Code](https://code.claude.com), [Codex](https://github.com/openai/codex), [GitHub Copilot](https://github.com/github/copilot-cli), [OpenCode](https://opencode.ai), [Cursor CLI](https://cursor.com/cli) and [Antigravity CLI](https://antigravity.google) session running on your computer, and the threads of [Zed](https://zed.dev)'s agent, and shows what each one is doing: which ones need you, which are working, and what they last said. It watches the sessions you start anyway, in any terminal, with nothing to set up in any of them. It runs entirely on your computer and has no dependencies beyond Node.

Tabherd is an independent project. It isn't made or endorsed by Anthropic, OpenAI, GitHub, or the makers of any other app it works with. It was called Claude Agents up to version 0.1.2. Say it "Tab Herd" or "tabberd": both are right.

## Install

Each [release](../../releases/latest) has a download for Windows, macOS (Apple silicon `arm64`, Intel `x64`) and Linux (`x64`, `arm64`). Each includes Node, so there's nothing else to install, and has a `.sha256` file beside it for checking the download. With Node already installed, it's also [on npm](#with-npm).

### Windows

On Windows, Tabherd is a desktop app with a window of its own.

- **With the installer:** download `tabherd-v<version>-windows-x64-setup.exe` and run it. It installs for you alone, without asking for administrator rights, into `%LOCALAPPDATA%\Tabherd`, and adds Tabherd to the Start menu.
- **From the zip,** without installing: download `tabherd-v<version>-windows-x64.zip` and extract it somewhere to keep it, such as `%LOCALAPPDATA%\Programs`. It holds one folder, `tabherd-windows-x64`. Run **Tabherd.exe** in it.

Neither is code-signed yet: signing through SignPath Foundation is waiting on their approval (see the [code signing policy](#code-signing-policy)). Until then, your browser and Windows SmartScreen may warn about them; see [Warnings when downloading and installing](#warnings-when-downloading-and-installing).

Tabherd starts the dashboard server in the background, with no console window, unless one is already running. It shows the dashboard in WebView2, the engine Edge uses, which comes with Windows. Nothing from your browser shows in its window, and sound plays without a click first. Links to pull requests and other sites open in your browser. Opening Tabherd while it's open brings its window to the front. Closing the window stops the server it started.

The header is the window's title bar: drag it to move the window, double-click it to maximize, and minimize, maximize and close are in its top right corner. The pin in the header keeps the window on top of other windows. Settings → Appearance → **Window** has the same, as *Keep on top*, and **Transparency**, which lets what's behind the window show through its background and cards, up to 80%. Text, buttons and dialogs stay solid. Both are only in the app, not in a browser.

### macOS and Linux

**The desktop app** has a window of its own, as on Windows:

- **macOS** (Apple silicon): download `tabherd-v<version>-macos-arm64.dmg`, open it and drag Tabherd to Applications.
- **Linux** (x64 or arm64, with WebKitGTK 4.1): install the .deb with `sudo apt install ./tabherd-v<version>-linux-x64.deb`, or the .rpm with `sudo dnf install ./tabherd-v<version>-linux-x64.rpm`, or make the AppImage executable (`chmod +x`) and run it. On an ARM computer, use the `arm64` ones.

> **Until the macOS app is signed by Apple,** it's signed ad hoc, so macOS asks before opening it the first time, and again for each new version you download; see [Warnings when downloading and installing](#warnings-when-downloading-and-installing). **When the first signed version is out, update to it.** From then on, macOS opens it without asking. Its release notes will say it's signed.

**Without the app,** the dashboard opens in a window of its own on macOS too, and in your browser on Linux; see below. With [Homebrew](https://brew.sh):

```
brew install tabherd/tap/tabherd
```

Then run `tabherd`. `tabherd --install` adds Tabherd to Applications on macOS, or to the applications menu on Linux, and `brew upgrade` keeps it current. It uses Homebrew's Node.

Or from a download:

1. Download `tabherd-v<version>-macos-arm64.tar.gz`, or the one for your system, and unpack it somewhere to keep it: `tar -xzf tabherd-v*.tar.gz -C ~/.local/share`. That makes the folder `~/.local/share/tabherd-macos-arm64`.
2. Run `./tabherd` in that folder.
3. To add Tabherd to your applications, run `./tabherd --install`: on macOS that's **Tabherd** in `~/Applications`, on Linux an entry in the applications menu. Both also add a `tabherd` command in `~/.local/bin`. `./tabherd --uninstall` removes them again.

**Intel Macs:** the `macos-x64` download won't be supported forever. We'll try to keep it updated until the official cutoff in 2029, but support may end sooner if it becomes too much for the team to keep up. The macOS desktop app is for Apple silicon only.

`tabherd` starts the dashboard server in the background if it isn't running, then opens the dashboard:

- **On macOS,** in a window of its own, never a browser. With the desktop app installed, it's the app. Otherwise, the first time, Tabherd makes a small app for its window, `~/.tabherd/Tabherd.app`, with tools every Mac has, so Intel Macs get it too. It shows the dashboard in macOS's own web view, as the desktop app does, with the system's title bar. Links open in your browser, sound plays without a click, the pin in the header keeps the window on top, and running `tabherd` again brings the window forward. Closing it leaves the server running until it stops by itself. If the window can't open, the dashboard opens in your browser, and `~/.tabherd/window.log` says why.
- **On Linux,** as an app window, with no tabs or address bar, if Chrome, Edge, Brave, Chromium or Vivaldi is installed, otherwise in your browser.

### With npm

On any system with Node 18 or later, run the newest version without installing it:

```
npx tabherd@latest
```

Or install it, for a `tabherd` command:

```
npm install -g tabherd
tabherd
```

This `tabherd` starts the dashboard server in that terminal and opens the dashboard, as above; Ctrl+C stops it. If the dashboard is already running, it opens that one instead. Betas are under `next`: `npx tabherd@next`. On macOS the dashboard opens in a window of its own, as above; elsewhere it opens in a browser. There's no applications menu entry this way.

### Warnings when downloading and installing

The downloads aren't code-signed yet (see the [code signing policy](#code-signing-policy)), so your browser, Windows and macOS may warn about them. Those warnings say the file is unsigned or new to them, which is expected for now. A warning that names a virus or other threat is different: don't open that file, and please [report it](SECURITY.md).

Before opening a download, you can check that it's the file the release published, with the `.sha256` file beside it. In the folder you downloaded both to:

- **Windows,** in PowerShell: `$f = 'tabherd-v<version>-windows-x64-setup.exe'; (Get-FileHash $f).Hash -eq (Get-Content "$f.sha256").Split(' ')[0]` answers `True`.
- **macOS:** `shasum -a 256 -c tabherd-v<version>-macos-arm64.tar.gz.sha256` answers `OK`.
- **Linux:** `sha256sum -c tabherd-v<version>-linux-x64.deb.sha256` answers `OK`.

**Windows:**

- **Downloading:** Edge may say the installer *isn't commonly downloaded*. Open the download's **⋯** menu, choose **Keep**, then **Show more** and **Keep anyway**. Other browsers have a similar **Keep**.
- **Running:** SmartScreen may say *Windows protected your PC*. Choose **More info**, then **Run anyway**.
- **The zip:** Windows marks the files extracted from a downloaded zip as downloaded too, so **Tabherd.exe** gets SmartScreen's warning the first time it runs. To skip it, right-click the zip before extracting it, choose **Properties**, tick **Unblock**, and choose **OK**.

**macOS:**

- Installing with Homebrew doesn't bring up these warnings.
- **The desktop app** isn't signed by Apple yet. It's signed ad hoc, so the first time you open it, and each new version you download, macOS says it can't check it for malware. Choose **Done**, then go to System Settings → Privacy & Security, where Tabherd is named near the bottom, choose **Open Anyway**, and confirm. Once a version signed by Apple is out, update to it, and this stops.

**Linux:** `sudo apt install ./tabherd-v<version>-linux-x64.deb` may end with *Download is performed unsandboxed as root as file … couldn't be accessed by user '_apt'*. That's apt reading the file as root, because its own user can't read your home folder. The package is installed all the same.

### Updating and uninstalling

On macOS and Linux, a server started by `tabherd` stops by itself 10 minutes after the last dashboard closes, and the next launch starts it again in a couple of seconds.

The dashboard can tell you when a new version is out, and how to update; see [Update alerts](#update-alerts).

To update on Windows, run the new release's installer, which installs over the old one. From the zip, replace the folder with the new release's. For the macOS app, open the new disk image and drag Tabherd to Applications, replacing the old one. On Linux, install the new .deb or .rpm as you did the first, or use the new AppImage in place of the old. From an archive, replace the folder; its name doesn't change between releases, so the `tabherd` command and its entry in your applications keep working. With npm, run `npm install -g tabherd@latest`; `npx tabherd@latest` already runs the newest. Settings, history and to-dos are kept in `~/.tabherd`, outside the app.

To uninstall on Windows, use Settings › Apps › Installed apps, or delete the zip's folder. Drag the macOS app from Applications to the Trash. On Linux, remove the package with your package manager, or delete the AppImage. From an archive, run `./tabherd --uninstall`, then delete the folder. With npm, run `npm uninstall -g tabherd`. Delete `~/.tabherd` too unless you want to keep your settings, history and to-dos.

## Run from source

With Node 18 or later, on any operating system:

```
npm start          # serve on http://localhost:4317 and open the browser
npm run serve      # serve without opening a browser
npm run check      # print a one-off table in the terminal
```

Set `PORT` to use another port. Set `CLAUDE_CONFIG_DIR` if your Claude config isn't in `~/.claude`; to watch more than one, see *Claude accounts* in [Settings](#settings). The server keeps its own settings in `~/.tabherd`; set `TABHERD_DATA_DIR` to use another folder.

The same launcher and shortcuts as a release can be set up from the source:

```
npm run install-shortcut     # add Tabherd to the Start menu, Applications or applications menu
npm run uninstall-shortcut   # remove it again
```

On Windows the launcher is a small C# program (`launcher/Tabherd.cs`), compiled with the C# compiler that comes with Windows, with its icon made from the logo. It opens the dashboard in an Edge app window. Run the install again after moving the folder or switching Node versions; it records which `node.exe` to use. On macOS and Linux it's a shell script, `launcher/tabherd.sh`, which uses the `node` on your PATH.

The desktop app is in `app/src-tauri`, built with [Tauri](https://tauri.app). Building it needs [Rust](https://rustup.rs): on Windows its MSVC toolchain (`rustup default stable-msvc`), with Visual Studio's C++ build tools; on Linux, WebKitGTK and the other libraries in [Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/). Then:

```
node scripts/stage-app.js    # put this Node beside the app as its server's Node, and make its icons
cd app/src-tauri
cargo run                    # build and open it; it starts a server unless one is running on PORT
```

`npm run build` builds the Windows release, the installer and the zip, with Tauri's command-line tool: `cargo tauri` if it's installed (`cargo install tauri-cli --version "^2" --locked`), otherwise its npm package. The design is in [docs/desktop-app.md](docs/desktop-app.md).

## Platform support

The dashboard itself (session cards, statuses, filters, sounds, notifications, history, to-dos and settings) is plain Node and runs the same on Windows, macOS and Linux. What differs is driving terminals: **Go to window**, **Catch up**, tab titles on the cards, and opening Claude from the repo menu, Resume and to-dos. Each terminal app offers different controls:

| Terminal | Opens Claude in | Go to window | Catch up | Tab titles |
| --- | --- | --- | --- | --- |
| Windows Terminal | a tab | the exact tab | yes | yes |
| macOS Terminal | a window | the exact tab | yes | partly |
| iTerm2 | a tab | the exact tab | yes | yes |
| Ghostty, macOS (1.4+) | a tab | the exact tab | yes | yes |
| Ghostty, Linux | a tab (1.4+) or window | the exact tab (1.4+) | in tmux | in tmux |
| kitty | a tab | the exact tab | yes | yes |
| WezTerm | a tab | the exact tab | yes | yes |
| GNOME Terminal | a tab | the exact tab | in tmux | yes |
| Ptyxis | a tab | the window | in tmux | in tmux |
| Konsole | a tab | the exact tab | yes | in tmux |
| tmux, in any terminal | a window | the exact pane | yes | yes |

"In tmux" means it works when the session runs inside tmux, whatever the terminal. A few need a setting first:

- **macOS**: the first time Tabherd drives Terminal, iTerm2 or Ghostty, macOS asks whether to allow it, naming the app Tabherd was started from. If it was refused, turn it on in System Settings › Privacy & Security › Automation. Terminal can't open a tab from a script, so it opens a window.
- **kitty**: remote control is off until `kitty.conf` has `allow_remote_control socket-only` and `listen_on unix:/tmp/kitty`, and kitty is restarted.
- **Konsole 25.12 and later** block typing into tabs until Configure Konsole › General › *Enable the security sensitive parts of the DBus API* is on.
- **Linux on Wayland**: GNOME doesn't let one app bring another's window forward, so Go to window switches to the tab and GNOME shows that the window is ready. KDE brings it forward.

Settings › New sessions › **Terminal** chooses where Claude opens; *Automatic* uses one this computer has. `npm run check-terminals` checks every terminal found on this computer with a stand-in session, not Claude, and prints what works.

Checked that way so far: Windows Terminal; tmux, kitty, WezTerm, GNOME Terminal and Konsole on Ubuntu 24.04; and Terminal, iTerm2, Ghostty, kitty, WezTerm and tmux on macOS, where a workflow repeats the check whenever the drivers change, except for kitty and WezTerm, which can't run there. Not yet checked: Ghostty and Ptyxis on Linux.


## What it shows

The header names the computer the dashboard runs on, with the version of Tabherd running under it.

The first time a browser opens the dashboard, a short tour points out each part of it, with **Skip tour** on every step, or Esc. It starts once every running session is on the page, and the page holds still while it runs: the cards don't update and only the tour can be clicked, though dings and notifications carry on. With no sessions running, it shows an example card, marked as one, which goes when the tour ends. A browser that has used the dashboard before doesn't get it. Settings → **Help** shows it again.

- **Status**: *Needs you* (blocked on a prompt or dialog), *Working*, *Shell running* (at the prompt while a background shell runs) or *Idle*, plus how long it has been in that state.
- **Activity**: the tools running now and for how long, the latest message or recap, and the last prompt. Click a message to expand it.
- **Time split**: how long the session has spent working, needing you and idle, such as *Working 1h 12m · Needs you 4m · Idle 38m*. Working time comes from the turn times Claude logs, less the time Tabherd saw it needing you; before Tabherd was running, a wait for you counts as working. Every other card's split is added up from the status changes Tabherd sees, and is saved in `~/.tabherd/status-times.json`, so a restart keeps it. ComfyUI jobs show their time queued.
- **Model and tokens**: the model, how full the context window is, output tokens and number of prompts.
- **Subagents**: running subagents with their current step, then recently finished ones.
- **Actions**: go to the session's window, catch up, open its folder, copy a `claude --resume` command, or stop the session. Clicking a session's name also goes to its window.

A card across the top, **Memory and models**, shows the computer's memory in use against what it has, and each NVIDIA graphics card's, from `nvidia-smi` when it's there. Under them it lists the models loaded in ComfyUI, LocalAI, Ollama, LM Studio and llama.cpp, each with the memory it takes and **Unload** where the app allows it. Where the app doesn't say what a model takes, as ComfyUI, LM Studio and llama.cpp don't, it's the model's size, marked ≈, as that's about what it takes; where some of an Ollama model is in the computer's memory rather than graphics memory, the line says how much is on the GPU. The line above the models, with how many there are and what they take together, closes the list and opens it again, which the browser remembers. It shows whatever the filter. Settings → Appearance → *Keep it in view* keeps it under the header while the cards below it scroll, with a long list of models scrolling inside it. *Memory and models* turns it off, and each loaded model then gets a card of its own, shown under All.

The tabs in the header filter the cards. **All** shows everything. The others are yours to change, and start as **Todo** (*Needs you* and *Idle*, with the to-do cards: everything whose turn it is), **Needs you**, **Working**, **Idle**, **Ticket done** and **Blocked**. Ticket done shows the sessions whose [tickets](#tickets) are all done or cancelled, whatever the session is doing, so work that's finished but still open stands out. Blocked shows the sessions and to-dos with a ticket that's [blocked](#tickets), waiting on others. They show once Settings → Tickets has a tracker, and filters saved before Blocked get it once, if there's room. *Queued* counts as Working, and so does *Shell running* on the Working tab, though a filter can pick Shell running on its own. Each tab counts its cards, in amber when one of them needs you.

- **Make one** from the **⋯** menu after the tabs, with **New filter…**. A filter picks statuses, apps, groups, tickets and priorities, and words that must be in the card's name or folder. A row with nothing ticked matches any. To-dos have no status, so a filter shows them only when it asks for them, and then only those from its apps, in its groups and with its words. *Show to-dos* shows those with tickets, if their tickets match too. *Manual to-dos* shows those written by hand, with no ticket, whatever tickets the filter picks. Filters saved before *Manual to-dos* get it wherever they showed to-dos.
- **Tickets** in a filter are the card's tickets' status: *To do*, *In progress*, *Done*, *Cancelled* (closed without being done), or *No ticket*. A card with several tickets goes by its least finished one, so it's *Done* only once every ticket is done or cancelled. A filter that picks tickets shows once Settings → Tickets has a tracker.
- **Waiting on others** in a filter is whether any of the card's tickets is [blocked](#tickets): *Blocked* or *Not blocked*, whatever the tickets' status. A card with no ticket isn't blocked. Tick *Not blocked* with a filter's other choices to leave out what's waiting on others. Like tickets, it doesn't apply to to-dos written by hand.
- **Priority** in a filter is the card's priority: *Urgent*, *High*, *Normal*, *Low*, or *No priority*. A to-do's is the one set on it, or else its most pressing ticket's, and a session's is its to-do's, or else its tickets'. It applies to to-dos written by hand too, which can have one set.
- **Change or delete one**: the same menu's **Edit** changes the tab you're on, and **Edit filters…** opens Settings → **Filters**, which lists them all to change, delete or move up and down the tabs, and has **Restore the usual filters** to put back the five above.

Filters are saved in `~/.tabherd/filters.json`, for every browser. The tab you're on is remembered in the browser.

Each card says which app the session is: **Claude**, **Codex**, **Copilot**, **OpenCode**, **Cursor**, **Antigravity**, **Zed** or **Herdbell Editor**, or another app such as [ComfyUI](#comfyui-and-localai) or a [bell](#herdbell). Once an app other than Claude has something on the dashboard, a list beside the filters shows only one app's sessions, and once there are [groups](#groups), another shows one group, or the sessions in none. The counts on the filters follow both lists, and both are remembered in the browser.

## Codex

Codex sessions get cards like Claude's, marked **Codex** (Claude's are marked **Claude**), and the dashboard does the same for them as for Claude's. Nothing needs setting up in Codex, and nothing changes if Codex isn't installed.

- **Status** comes from Codex's background service, which runs your Codex sessions and reports each one's state as it changes: *Needs you* when it's waiting for an approval or an answer, *Working* or *Idle*. Tabherd connects to it through `codex app-server proxy`, and only once the service is running, so it never starts the service itself. It never answers an approval: Codex asks those in the session's window.
- **Activity, model and tokens** come from the session's file in `~/.codex/sessions` (or `$CODEX_HOME/sessions`), read a few new bytes at a time like a Claude transcript. A session's subagents are listed on its card, as Claude's are.
- **Go to window** finds the session's tab by its title, which Codex sets to the session's name. A session Codex hasn't named yet is matched only when it's the one unmatched Codex window, so until then its card has no Go to window.
- **Catch up** sends the question with `codex queue`, through Codex's service, and brings the window forward if it's known. Nothing is typed into the window, so nothing there can be answered by it. An idle session starts on it at once, a busy one after its current turn.
- **Stop** interrupts the turn the session is running, then ends the Codex in its window. If the window isn't known, it interrupts the turn and says to close the window yourself.
- **Starting Codex**: the repo menu and to-dos start Claude, Codex, Copilot, OpenCode, Cursor or Antigravity, as Settings → New sessions says. The repo menu has the same choice at its top, and a to-do can name its own. A Codex to-do opens `codex` in its folder. Codex chooses its session's ID itself, so the dashboard links the to-do to the first session that starts in that folder within a minute, and names that session after the to-do.
- **History** lists closed Codex sessions too, and **Resume** opens your terminal in the session's folder running `codex resume <id>`.

With *Skip permission prompts* on, Codex sessions the dashboard opens or resumes run with `--dangerously-bypass-approvals-and-sandbox`. A session Codex runs outside its background service, such as one in an Administrator terminal or started with `--profile` or most `-c` options, isn't shown. When a Codex window closes, its card goes at once if the dashboard knew the window, or within about a minute, when Codex unloads the session, if it didn't.

## Background runs

Sessions run headless, with `claude -p`, show too: a background PR review, say, or a scheduled job. Claude registers them as it does sessions in a terminal, so Tabherd tells them apart by how they were started (`claude -p`, or the Agent SDK) and marks their cards **Background**. They have no window, so their cards have no Go to window or Catch up. Stop still ends them.

A background run doesn't wait at a prompt when it's done: it exits. When one the dashboard saw running exits, it dings as finished, unless you stopped it, and its notification reads *Finished in the background*. Clicking its name there resumes it in a terminal tab, running `claude --resume <id>` in its folder, so you can ask about what it did. History lists background runs too, tagged **Background**, and its **Background runs** switch hides them, for when scripts run `claude -p` often.

## GitHub Copilot

GitHub Copilot's sessions get cards marked **Copilot**: the Copilot CLI's, and the agent sessions VS Code runs on the same Copilot runtime, which keep their state in the same place, `~/.copilot/session-state` (or `$COPILOT_HOME`).

- **Which sessions are open** comes from Copilot's own list of open sessions and the lock each one's process holds. A lock left by a process that's gone doesn't count.
- **Status**: *Needs you* while an approval Copilot asked for is unanswered, or while its ask_user tool waits for an answer; *Working* while Copilot's list says so, or a turn or tool is running; otherwise *Idle*.
- **Activity**: the last prompt and reply, the tools running, the model and output tokens, from the session's `events.jsonl`, read a few new bytes at a time.
- **Go to window**, **Catch up** and **Stop** work for the CLI as they do for Claude. A VS Code session runs inside VS Code, with all its others, so its card only has Go to window, which brings up VS Code.
- **Starting Copilot**: once the Copilot CLI is installed, Settings → New sessions, the repo menu and a to-do's *Start with* offer it. A to-do starts `copilot --session-id=<new id> --name "<the to-do's title>"`, so, as with Claude, the server knows which session the to-do became.
- **History and Resume**: the CLI's closed sessions are listed, and Resume runs `copilot --resume=<id>`. *Skip permission prompts* adds `--allow-all`. Save and close takes CLI sessions too.

## OpenCode

OpenCode's sessions get cards marked **OpenCode**. OpenCode 2 runs a background service that all its windows use, and the dashboard asks it what each session is doing. The service's address and password are in `~/.local/state/opencode/service.json` (or under `$XDG_STATE_HOME`). The password only goes to a service on this computer.

- **Which sessions have cards:** each one an OpenCode window shows, and any that's working or waiting on you without one. A window is matched to its session by its tab's title, which OpenCode sets to *OC | <the session's title>*, or by the `--session` it was started with. When two sessions share a title, neither is guessed.
- **Status:** *Needs you* while it asks permission or a question; *Working* while a turn runs; otherwise *Idle*. A turn that failed needs you too.
- **Activity:** the last prompt and reply, the model and output tokens.
- **Catch up** sends its prompt through the service, as Codex's does, so nothing is typed into the window. **Stop** interrupts the turn, then ends OpenCode in its window. **Complete** and Save and close take OpenCode sessions too.
- **Starting OpenCode:** choose *OpenCode* in Settings → New sessions, in the repo menu, or in a to-do's **Start with**. The repo menu opens `opencode` in the repo. A to-do's **Start** first makes the session through the service, titled after the to-do and in the to-do's folder, then opens `opencode --session <id>`, so the to-do knows its session from the start. If the service isn't running, it's started with `opencode service start`, as OpenCode's windows would.
- **History and Resume:** closed sessions are listed, including those that closed while the dashboard wasn't running, which it reads from the service while the service is running. Resume runs `opencode --session <id>`. *Skip permission prompts* adds `--auto`.

## Cursor CLI

The Cursor CLI's sessions (`cursor-agent`) get cards marked **Cursor**. Cursor keeps each chat in `~/.cursor/chats/`, with a `meta.json` giving its folder and title, and writes what's asked and answered to a transcript in `~/.cursor/projects/<folder>/agent-transcripts/`. `CURSOR_CONFIG_DIR` and `CURSOR_DATA_DIR` move them, as they do for Cursor.

- **Which chats have cards:** each one a `cursor-agent` window shows. Cursor records no process for a chat, so a window is matched to its chat by its tab's title, which Cursor sets to the chat's title, or by the `--resume` it was started with. A new chat has no title until its first prompt, so until then its window goes with the chat begun in it since it started. When two chats share a title, neither is guessed.
- **Status:** turn on Cursor's status indicators, with `/status-indicators` in any Cursor window, and its tab titles say whether it's working, waiting for you or ready. The dashboard then shows *Needs you* while Cursor waits for an approval, with the command it wants to run, or for your answer. Without them, it only knows from the transcript whether a turn is running, so a chat waiting on an approval shows *Working*. A turn that failed needs you too.
- **Activity:** the last prompt and reply, and the tool calls of the step running. Cursor's transcript has no times, so the reply's time is when the dashboard read it.
- **Go to window**, **Catch up** and **Stop** work as they do for Claude: Catch up types its prompt into the window. **Complete** and Save and close take Cursor chats too.
- **Starting Cursor:** choose *Cursor* in Settings → New sessions, in the repo menu, or in a to-do's **Start with**. The repo menu opens `cursor-agent` in the repo. A to-do's **Start** first makes an empty chat with `cursor-agent create-chat` in the to-do's folder, then opens `cursor-agent --resume <id>`, so the to-do knows its chat from the start. Cursor names the chat after its first prompt, not after the to-do.
- **History and Resume:** closed chats are listed, and Resume runs `cursor-agent --resume <id>` in the chat's folder, where Cursor keeps it. *Skip permission prompts* adds `--force`.
- **Not yet:** subagents.

## Antigravity CLI

Google Antigravity's command-line agent (`agy`) gets cards marked **Antigravity**. It keeps its conversations in `~/.gemini/antigravity-cli`: `conversation_summaries.db` has each one's title, folder and status, and `conversations/<id>.db` its prompts, replies and tool calls. Both are SQLite, which the dashboard reads with Node's own `node:sqlite`, so Antigravity needs Node 22.13 or later. The desktop app and the downloads include one; with an older Node, there are no Antigravity cards.

- **Which conversations have cards:** each one an `agy` window has open. agy doesn't set its tab's title, so a window is matched to its conversation by when each began: the newest open one begun since the window started, or the one it was started on with `--conversation`. On Windows, a conversation is open while agy holds its `presence/<id>.lock`. A new window has no card until its first prompt, when agy begins the conversation.
- **Status:** *Working* while a turn runs; *Needs you* while a step waits for your approval or agy asks you something; otherwise *Idle*. A turn that ended in an error needs you too.
- **Activity:** the last prompt and reply, and the tool calls of the step running, with agy's own summary of each.
- **Go to window**, **Catch up** and **Stop** work as they do for Cursor: Catch up types its prompt into the window. **Complete** and Save and close take Antigravity conversations too.
- **Starting Antigravity:** choose *Antigravity* in Settings → New sessions, in the repo menu, or in a to-do's **Start with**. They open `agy` in the folder. agy picks its conversation's ID when it's first asked something, so a to-do is linked to the first conversation begun in its folder within ten minutes of **Start**.
- **History and Resume:** closed conversations are listed, and Resume runs `agy --conversation <id>` in the conversation's folder. *Skip permission prompts* adds `--dangerously-skip-permissions`.
- **Not yet:** subagents, and the Antigravity desktop app's own conversations.

## Zed

The threads of [Zed](https://zed.dev)'s own agent, in its Agent Panel, get cards marked **Zed**. Zed keeps them in `threads.db` in its data folder (`~/Library/Application Support/Zed` on macOS, `~/.local/share/zed` on Linux, `%LOCALAPPDATA%\Zed` on Windows), as SQLite with each thread compressed with zstd. The dashboard reads it with Node's own `node:sqlite` and `zlib`, so Zed needs Node 22.15 or later. The desktop app and the downloads include one; with an older Node, there are no Zed cards.

Zed doesn't save what a thread is doing, so its cards show what can be pieced together:

- **Which threads have cards:** while Zed is running, each thread prompted or changed since it started, until it's been idle for six hours. Subagents' threads don't get cards of their own.
- **Status:** *Working* from when a prompt is sent until the reply ends the turn. Zed saves a reply only once its round of tools has finished, but writes each prompt to `Zed.log` as it's sent, so a thread shows as working straight away. *Needs you* when a turn fails, if it's the only thread going, as Zed's log doesn't say which thread's turn failed.
- **Approvals, on macOS:** Zed keeps the computer awake while a thread works, which `pmset -g assertions` lists as "Agent thread in progress", and stops while one waits for your approval. So a thread still going while Zed keeps the computer awake for none is waiting for you, and shows *Needs you*. That's certain with one thread going; with several, the dashboard can't tell which is waiting, so they stay *Working*. Zed's setting `"agent": { "prevent_idle_sleep": false }` turns this off. Windows and Linux don't say, so a thread waiting for approval shows *Working* there.
- **Activity:** the last prompt and reply, the model, and the tool calls of the last round, once it has finished.
- **Go to window** runs Zed's own command on the thread's folder, which brings up the window with that project in it. **Catch up**, **Stop**, **Complete** and Save and close don't work: Zed runs every thread in its one process, and nothing else can send a thread a prompt or cancel it.
- **History:** closed threads are listed, from `threads.db`. They're reopened in Zed, from its agent panel's history, so they have no Resume.
- **Claude Code and Codex in Zed:** Zed's agent can run Claude Code, through the Agent SDK, and Codex. Their sessions get Claude's and Codex's own cards, tagged **Zed**, with only Go to window, as Zed runs them. A Claude session Zed runs keeps saying it's working after its turn ends, so its card goes by its transcript instead.

[Herdbell Editor](#herdbell), a build of Zed, tells the dashboard exactly what each thread is doing.

## Herdbell

[Herdbell](https://github.com/tabherd/herdbell) is a small format for saying what coding agents are doing. A program that runs agents, or a plugin inside one, is a bell: it writes a status file for each of its threads, in `~/.herdbell/status/<bell>/` (or `$HERDBELL_HOME/status/<bell>/`), and says in it how to go to the thread, send it a prompt or cancel its turn. The dashboard reads every bell's files, so it shows each thread exactly, with nothing to set up. The first bell is [Herdbell Editor](https://github.com/tabherd/herdbell-editor), Zed with the changes that make it one.

- **Which threads have cards:** each one with a status file, while the program that wrote it is running. Where the file says when that program started, it must have started then, or its process ID now belongs to another program. A file that can't be read, or has a version of the format or a state the dashboard doesn't know, is left out.
- **Cards:** marked **Herdbell Editor**, or with the bell's own name, with the thread's title and folder, the agent running it, the bell's version, and how long it's been in its state.
- **Status:** exact. *Working* while a turn runs; *Needs you* while it waits for your approval, with the tool and what it wants to do, or for your answer, and after a turn that failed, with its error; otherwise *Idle*, after a cancelled turn too.
- **Actions:** only those the bell's file offers. **Go to window** opens the thread through the bell's link. **Catch up** sends it the catch-up prompt, and **Stop** cancels its turn, by running the bell's own commands; the thread stays open. **Complete** and Save and close don't take them.
- **Herdbell Editor:** its threads' model, last prompt and reply, and tools come from `threads.db` in its data folder (`~/Library/Application Support/Herdbell Editor` on macOS, `~/.local/share/herdbell-editor` on Linux, `%LOCALAPPDATA%\Herdbell Editor` on Windows), read as Zed's is. Closed threads are in History, and **Resume** opens one again through the last link its file gave, which starts Herdbell Editor if it isn't running.
- **Claude Code and Codex in a bell:** where a bell names a thread by the session's own ID, that session's own card takes the bell's status and actions, tagged with the bell.

[docs/herdbell.md](docs/herdbell.md) has more on how Tabherd reads Herdbell.

## ComfyUI and LocalAI

The dashboard also shows what ComfyUI and LocalAI are doing, as cards marked **Comfy** and **LocalAI**. They join the app list in the header once they have something to show. Nothing needs setting up in either, unless LocalAI has an API key.

**ComfyUI.** Comfy Desktop keeps a record of each ComfyUI it runs, with its port, so every installation that's running is found, whatever its port. A ComfyUI run some other way is looked for at Settings → Other apps → *ComfyUI address*, `http://127.0.0.1:8188` unless you set another. Each job gets a card:

- **Working**, the job running now. Comfy Desktop's window title gives its progress, which goes on the card as a bar on Windows. ComfyUI only sends progress to the window that queued a job, so there's no other way to see it.
- **Queued**, with its place in the queue.
- **Finished** jobs leave the dashboard at once. Finishing dings, and the notification list says it finished, with its first output image. A **Failed** job keeps its card, with the error, as needing you, until you **Clear** it.

ComfyUI can stop answering for a minute or more, as while it loads a model. Until it answers again, its cards stay as they were, while Comfy Desktop says it's running, or for two minutes for a ComfyUI run some other way.

A job is named after its saved workflow; one queued from an unsaved workflow is called *Unsaved workflow*. **Go to window** brings up Comfy Desktop. **Stop** ends the running job and **Cancel** takes a queued one out of the queue, each after a second click. The output images come through the dashboard's own server, which only passes on those of jobs it has reported, for a day.

The models ComfyUI has loaded are listed on the Memory and models card, each with what it is (diffusion model, text encoder, VAE, LoRA and so on), the workflow that loaded it, and the size of its file, which is about what it takes in memory. ComfyUI doesn't list them itself. They're the model files named in the latest job's workflow, which ComfyUI keeps in memory after the job for the next one. **Unload** frees them, all at once, as ComfyUI only frees them all together. They're listed again once another job runs. If ComfyUI frees them itself, to make room or from its own menu, the list doesn't know until the next job.

**LocalAI.** It's found at Settings → Other apps → *LocalAI address*, `http://127.0.0.1:8080` unless you set another, with the API key there if LocalAI has one. It shows:

- **Each loaded model**, on the Memory and models card, with the graphics memory, memory and CPU it's using, and **Unload** to free them.
- **Each model that's working**, on a request from LocalAI's own chat or from another app, as a *Working* card of its own. LocalAI doesn't list the requests it's answering, so this goes by the processor its model's backend is using, which is near zero when it's idle: the card comes when it's busy and leaves a few seconds after it's quiet again. One that worked half a minute or more dings when it stops. A model on another computer, through LocalAI's distributed mode, gets no reading, so no card.
- **Each download or install** in progress, with its progress and size, and **Cancel**. Finishing dings.
- **Each agent chat** that's running (*Working*, with **Stop**) or paused at its step limit (*Needs you*). One that finishes leaves the dashboard and dings.
- **Each agent job** running or queued, with **Cancel**. One that finishes leaves and dings.

A chat, agent job or download that fails keeps its card, as needing you, until you **Clear** it. Cleared cards stay cleared, in every browser, in `~/.tabherd/dismissed.json`.

**Open in LocalAI** opens LocalAI's own page.

**Ollama** and **LM Studio**: each loaded model is listed on the Memory and models card, marked with its app, with its size, context and, for Ollama, the graphics memory it holds and when Ollama will unload it, and **Unload**. Ollama is found at Settings → Other apps → *Ollama address*, else `OLLAMA_HOST`, else `http://127.0.0.1:11434`. LM Studio's local server must be on (its Developer tab, or `lms server start`); it's found at *LM Studio address*, else the port it last served on, else `http://127.0.0.1:1234`, with *LM Studio API token* if LM Studio requires one. Neither tells anyone but the caller about downloads or requests in progress, so those don't get cards.

**llama.cpp**: the model llama.cpp's server (`llama-server`) has loaded is listed on the Memory and models card too, with its size, context, quantization and how many requests it's answering at once. In router mode (`--models-dir` or `--models-preset`), each model loaded or loading is listed, and **Unload** unloads one; a server started with one model (`-m`) keeps it until it's stopped, so it has no Unload. It's found at Settings → Other apps → *llama.cpp address*, else `LLAMA_ARG_HOST` and `LLAMA_ARG_PORT`, else `http://127.0.0.1:8080`. LocalAI's default is the same port; Tabherd tells the two apart by what they answer, so whichever is running there shows.

## Groups

Groups gather sessions by project, client or anything else, each with a name and a colour. Make them in Settings → **Groups**, or from a card: its group button, which reads *No group* while the card is pointed at, has **New group for** the card's folder.

- **By folder.** A group has folders, and a session or to-do in one of them, or in a folder inside it, is in that group. If several groups' folders hold it, the nearest folder wins. New sessions there join with nothing to do. A to-do without a folder goes by the folder it will start in.
- **By ticket.** Once there's a tracker in Settings → [Tickets](#tickets), a group can list tickets too: every ticket in a tracker, those with a key prefix such as `OPS`, or a GitHub repository's, as `owner/repo`. A session or to-do linked to one of them is in that group, whatever its folder, as soon as the ticket's been looked up. If its tickets match more than one group, its first ticket that matches decides, with a prefix or repository ahead of a whole tracker. Removing a tracker takes it out of the groups.
- **By hand.** The group button on a card moves that session or to-do to another group, or to none. It stays there, kept by its session ID so it's still there when resumed, until **Follow its folder again** (*Follow its tickets and folder again* once groups list tickets). A to-do moved by hand passes its group on to the session it starts.
- **On the card.** The group's colour runs along the top of the card, and its name is on the button. The left edge still shows the status. History shows each session's group, and the repo menu marks a group's folders with a dot in its colour.
- **Sections.** Settings → Groups → **Sections by group** puts each group's cards under its name, in the order the groups are listed, with the sessions in no group last. Clicking a section's name closes it, hiding its cards, and clicking again opens it. A closed section still shows how many cards it has, and how many of its sessions need you. The browser remembers which are closed.

The colours are a set of eight, each tuned for light and dark and kept apart from the status colours. In Settings, a group's folder box suggests the folders and repos from the repo menu, and takes any full path, with `~` for your home folder. Its tickets box suggests your trackers and their key prefixes, and takes several prefixes at once, as `OPS, INFRA`. Groups are saved in `~/.tabherd/groups.json`, for every browser.

## To-dos

**+ To-do** in the header adds a card with a title and notes, for work you want to give Claude later. To-do cards sit at the top of the grid, with a dashed border, and count under All and Todo. They're sorted by their tickets' status: to-dos without a ticket first, then those whose ticket is in progress, to do, and done, each furthest along first. A Linear ticket goes by its state's place in its team's workflow, so *Ready for QA* comes before *In Review*, and *Todo* before *Backlog* and *Triage*; other trackers' tickets go by their group, then by status name. A to-do with several tickets goes by its least finished one. Settings → Appearance → *To-do order* switches to *By priority* or *Oldest first*. Ctrl+Enter saves from the notes box.

**Priority:** a to-do's is its ticket's, or the one its dialog's *Priority* sets: *Urgent*, *High*, *Normal* or *Low*. One set by hand wins over its ticket's and stays with the session it starts. A to-do's card, and its session's, shows its priority at the top: one set by hand in darker text, or else its most pressing ticket's, which hovering names. Without one, a to-do with several tickets goes by its most pressing. Urgent to-dos come first in every order, then the rest as *To-do order* says. *By priority* puts Urgent first and to-dos with no priority last, each priority by ticket status, then oldest first. See [Tickets](#tickets) for where tickets' priorities come from.

With a tracker in Settings → Tickets, pasting a ticket's link or key as a new to-do's title fills it in from the ticket: the ticket's title, its description as the notes if they're empty, and the ticket in *Tickets*, so the session starts linked to it. The line under the title says which ticket it came from, or why it couldn't. Jira Cloud's descriptions come as text, with lists, links and code kept. See [Tickets](#tickets). A tracker can also bring in every ticket assigned to you as a to-do, and new ones as they come; see [Importing to-dos](#importing-to-dos).

**Start** opens Claude in the to-do's folder, in your terminal, running `claude --session-id <new id> --name "<the to-do's title>" "<the to-do>"`, so the session is named after the to-do in its tab's title and Claude's session list, and starts on the to-do at once: it's asked the to-do's title, its notes and its tickets, each with its link. The other apps are asked it the same way. The notes are cut to keep it under 5,000 characters, and on Windows straight double quotes in it become curly ones. An imported to-do's notes are its ticket's description, written by whoever wrote the ticket, so with *Skip permission prompts* on, read them before you start it. Once another app is installed, the to-do's **Start with** chooses Claude, Codex, Copilot, OpenCode, Cursor or Antigravity, or leaves it to Settings; see [Codex](#codex), [GitHub Copilot](#github-copilot), [OpenCode](#opencode), [Cursor CLI](#cursor-cli) and [Antigravity CLI](#antigravity-cli). A to-do doesn't need a folder: without one, it starts in Settings → To-dos → **Start in**, your repos folder unless you set another, where Claude can make a new project. The card says where it will start.

**Claude in VS Code**: with VS Code and its Claude Code extension installed, *Claude (VS Code)* is a choice wherever an app is: Settings → New sessions, the repo menu and a to-do's **Start with**. In place of a terminal tab, VS Code opens the folder (its window, if it has one), and the extension opens a Claude tab there with the to-do filled in, as a terminal's session is asked it, for you to send. The extension picks the session's ID, so the to-do is linked to the first session VS Code starts in its folder within half an hour. The extension signs in with the Claude account in VS Code's environment, so when VS Code isn't open, the dashboard starts it with the account Settings → Claude accounts chooses for new sessions. When VS Code is already open, it keeps the account it started with, and the dashboard says so. To use an account even then, make a VS Code profile whose settings set `CLAUDE_CONFIG_DIR` in `claudeCode.environmentVariables`, install the Claude Code extension in it, and name the profile under Settings → Claude accounts → *Its VS Code profile*: folders then open in that profile. Copilot isn't offered: VS Code's own Copilot chats don't get cards.

**Choose folder** picks one first, from where Settings → To-dos says:

- **Repo menu** (the default): the ☰ menu opens for choosing. Click a repo.
- **Any folder**: the system's folder picker (zenity or kdialog on Linux), which the server opens in front of the dashboard.

Both open at **Start in**.

The server makes up the session ID, so it knows which session the to-do turned into. Once that session appears, its card replaces the to-do's, with the to-do's title and notes at the top and **Copy** to paste them again. If no session turns up within a minute, the to-do's card says so and offers **Start again**.

**Carrying on a ticket's session**: when a closed session in History had one of the to-do's tickets, the to-do's button says **Resume** instead of **Start**, and hovering it names that session. It resumes the last such session, in its own folder and app, as History's **Resume** does, and the to-do goes onto its card. The session isn't asked the to-do, since it has worked on its ticket already. Sessions whose folder has gone, whose app isn't installed any more, and background runs aren't resumed; without another, the to-do starts a new session.

When the session closes, the to-do goes too. Its title and notes stay with the session in History, and resuming the session brings the to-do back on its card. A session closed before Claude was asked anything has nothing to resume, so its to-do comes back to its own card instead, with its folder, ready to start again. **Delete** asks for a second click. To-dos are saved in `~/.tabherd/todos.json`.

## Group summaries

The summaries button in the header opens a summary of each [group](#groups), written by Claude from its open sessions, to-dos and tickets, and the sessions it closed in the last day. Each has a headline, **Now**, with each piece of work in progress and where it stands, and **Coming up**, most pressing first: sessions waiting on you, to-dos and tickets next in line, and loose ends. Sessions in no group get a summary of their own, under *No group*. **Show cards** shows only that group's cards, as the group list in the header does.

Turn them on in Settings → **Group summaries**, with how often they're written: every 5, 15, 30 or 60 minutes, and only while a dashboard is open. A group is written again only once something in it has changed, and all that have are asked about at once. ↻ writes every group again now. Claude runs with `claude -p`, with no tools at all, only what the dashboard shows, and uses your Claude plan; its runs don't get cards or go in History. Settings → Claude accounts → *Tabherd's own Claude uses* picks the account, once more than one is watched. Summaries are saved in `~/.tabherd/summaries.json`.

## Did I forget something?

Once a day, a check looks for work that's slipped. Turn it on in Settings → **Did I forget something?**, where *From* sets the time of day: it runs the first time a dashboard is open after then, and **Run now**, above the cards, runs it at once. It lists:

- **Sessions waiting on you** for more than 15 minutes, and **open sessions idle** for more than 4 hours.
- **Sessions closed without being marked complete** in the last 3 days. Background runs are left out.
- **To-dos not started** after 3 days, and **to-dos whose ticket is in progress** with no session working on it.
- With **connectors** ticked, **things asked of you or promised by you** in them, such as Slack or email, that aren't done and aren't already on your to-do list or in an open session. Claude finds these, with `claude -p`.

The list sits above the cards, under *Did I forget something?* with how many there are, and opens or closes with a click; the browser remembers which. Each item has what to do next: **Go to window**, **Resume**, **Start** or **Show card** for Tabherd's own, and **Open** and **Add as to-do** for what Claude found. **Add as to-do** makes a to-do with the message's gist, who it's from and its link. ✕ dismisses an item, and a dismissed one doesn't come back. Cards the list names are outlined, with a *Forgotten?* tag. Tabherd's own items drop off by themselves once they're dealt with: the session answered or marked complete, the to-do started. What Claude found stays until it's dismissed or made a to-do, or for three weeks, as each day's search only looks back to the last.

**Connectors** are the ones the Claude account has, such as claude.ai's Slack or Microsoft 365 connectors, or MCP servers added to Claude Code. **Find connectors** lists them, starting Claude to ask; tick those Claude may search. Nothing is searched until you tick one. Claude gets only their tools whose names say they read, such as `slack_search_public` or `outlook_email_search`, and none that send, post, create or delete, nor Claude Code's own tools: each connector lists which it would use, and one with none isn't searched. Anything else is refused without asking, as `--permission-mode dontAsk` does. The search looks back to the last check, a day at least and a week at most, and uses your Claude plan. Settings → Claude accounts → *Tabherd's own Claude uses*, once more than one account is watched, picks the account it runs as, and so its connectors. Its runs don't get cards or go in History. What it finds is saved in `~/.tabherd/forgotten.json`.

## Settings

The gear button in the header opens Settings, one section at a time, picked from the list down its left side. It opens at the section last used.

**Claude accounts**: Claude Code keeps each account it signs in to in a folder of its own, `~/.claude` unless `CLAUDE_CONFIG_DIR` names another. Only the default folder's sessions get cards at first. Tick the other `~/.claude-*` folders listed here to watch those accounts too, or add any other folder by its full path. With more than one watched, each Claude card and History entry is tagged with its folder's name, a list beside the app list in the header shows one account's sessions, and *New Claude sessions use* chooses the account the repo menu and to-dos start Claude with. They run `claude` with `CLAUDE_CONFIG_DIR` set to that folder, and Resume uses each session's own.

**New sessions**: once another app is installed, *Claude*, *Claude (VS Code)*, *Codex*, *Copilot*, *OpenCode*, *Cursor* or *Antigravity* chooses the app the repo menu opens, and to-dos start in unless they name one. *Skip permission prompts* (off by default) makes every session the dashboard opens, from the repo menu, Resume or a to-do, run `claude --dangerously-skip-permissions`, `codex --dangerously-bypass-approvals-and-sandbox`, `copilot --allow-all`, `opencode --auto`, `cursor-agent --force` or `agy --dangerously-skip-permissions`. They then edit files and run commands without asking first. Only turn it on if you'd run them that way yourself in those folders. *Terminal* chooses which terminal they open in, where there's more than one; see [Platform support](#platform-support).

**Appearance** has *Language*, *Theme*, *Status colours*, *To-do order*, *Card size* and the *Memory and models* card, which can be turned off. **Language**: *Automatic* (the default) follows the browser's languages, and *English* or *Español* sets one. Changing it reloads the page. The Spanish is a first translation, so some of it may read oddly; corrections are welcome. A few of the server's messages, those with details in them, stay English. **Theme**: *System* (the default) follows the system's light or dark mode. *Light* or *Dark* sets one regardless. **Status colours**: *Colour-blind* shows Working in blue and Needs you in orange, in place of green and amber, which red-green colour blindness makes hard to tell from each other and from Idle's grey. Each status gets a shape too: a dot for Working, a triangle for Needs you, a ring for Idle, with a dashed edge on its card, and a square for Shell running. Tickets' dots get shapes too, as Linear draws them: a ring for *To do*, half full for *In progress*, full for *Done*, and struck through for *Cancelled*.

**Card size** sets how the cards are laid out:

- **Fit content** (the default): each card is as tall as its content, so cards in a row can differ.
- **Small**, **Medium** or **Large**: every card is the same size. Small fits the most on screen, Medium is about as wide as Fit content, and Large leaves room for subagents and PRs. Each header line stays on one line and is cut off with "…" if it's too long; the full path is in the tooltip. The buttons stay at the bottom, and anything that doesn't fit in between scrolls inside the card, with a shadow at the edge showing there's more.

**Notifications**: *Keep the list after a reload* (on by default) saves the notification list, so reloading or reopening the dashboard keeps it.

**Filters**: the tabs after All, in their order, each with what it shows, to move, change or delete; **Add filter**; and **Restore the usual filters**. See [What it shows](#what-it-shows).

**Groups**: each group's name, colour, folders and tickets, and *Sections by group*. See [Groups](#groups).

**Other apps**: ComfyUI's, LocalAI's, Ollama's, LM Studio's and llama.cpp's addresses, and LocalAI's API key and LM Studio's token. The key and token are kept encrypted (see [Secrets](#secrets)) and never sent back to the page. See [ComfyUI and LocalAI](#comfyui-and-localai).

**Tickets**: the ticket systems, or trackers, that sessions will be linked to: Jira sites, Linear, GitHub Issues and Zendesk, as many as you use. **Add a tracker** asks for what its type needs:
- **Jira:** the site's address, an email and API token, and optionally its projects' key prefixes. Leave the email empty for a Data Center personal access token.
- **Linear:** a personal API key, and optionally team key prefixes.
- **GitHub Issues:** nothing; it uses `gh`'s sign-in.
- **Zendesk:** the address, and an email and API token, or an OAuth access token.

**Test** signs in and says as whom, or what's wrong; a tracker is tested as it's saved. **Edit** keeps the saved token unless you type a new one, and **Remove** asks for a second click. A tracker whose last lookup failed says why. *Import to-dos* makes a to-do of each ticket assigned to you, with *Import every* and **Import now** below the list; see [Importing to-dos](#importing-to-dos). See [Tickets](#tickets) for linking them to cards.

**To-dos**: where a to-do's folder is chosen from (the repo menu or any folder), and the folder that choice starts at. See [To-dos](#to-dos).

**Group summaries**: how often Claude writes them, or never. See [Group summaries](#group-summaries).

**Did I forget something?**: *Check every day*, the time of day it runs from, and the connectors Claude may search. See [Did I forget something?](#did-i-forget-something).

**Repo menu**: every folder and repo under the repos folder, nested as in the ☰ menu, each with a tick box. Untick one to hide it, and everything inside it, from the menu. What's inside a hidden folder is greyed out but keeps its own setting, so ticking the folder again brings back exactly what was shown before. A folder with some repos hidden says how many, in amber. The filter box works like the menu's. A hidden path that's no longer in the repos folder is listed underneath, with ✕ to remove it.

**Help**: *Show the tour* shows the first-run tour again. See [What it shows](#what-it-shows). *Tell me when a new version is out* turns update alerts on or off, *Tell me about betas and other prereleases too* includes prereleases, and **Check now** checks at once. See [Update alerts](#update-alerts).

Appearance, Notifications and Sections by group are saved in the browser, so each browser profile remembers its own choice. The rest are saved by the server, in `~/.tabherd/settings.json`, `~/.tabherd/filters.json` and `~/.tabherd/groups.json`, so every browser shares them.

## Config Assistant

Setup that changes other apps lives on a page of its own, the Config Assistant, apart from the dashboard: open it from Settings → Claude accounts, at `/assistant`, or with `tabherd setup`. It lists the tasks that apply to this computer. Each shows what it would change before anything changes; **Apply** does it, and **Undo** puts it back. What Undo needs is kept in `~/.tabherd/assistant.json`.

- **A VS Code profile for each Claude account** (with VS Code, the Claude Code extension, and an account other than the default watched): makes the profile "Claude: <account>" (a VS Code window opens in it, which you can close), installs the Claude Code extension in it, sets `CLAUDE_CONFIG_DIR` in its `claudeCode.environmentVariables`, and names it in Settings, so Claude (VS Code) opens folders there for that account. A profile's settings with comments in them are left alone. Undo puts its settings and Settings' choice back; VS Code can't remove a profile from its command line, so remove one you don't want in VS Code (Manage → Profiles).

## Catch up

**Catch up** goes to the session's window and asks: *"Catch me up: where do things stand? Briefly cover what's done, what's in progress, and anything you need from me."* Set `CATCH_UP_PROMPT` to change the wording. The server holds the prompt, so the API can't be used to type anything else into an agent.

The keystrokes go to that session only, never to whichever window has focus, so they can't land in the wrong place. On Windows they go straight into the session's console input, with Enter sent on its own a moment after the text. On macOS and Linux the terminal's own scripting, or tmux, types into the session's tab: the prompt is marked as a paste and Enter follows it. Either way Claude Code submits the prompt rather than treating Enter as part of a paste. If the session is busy, Claude Code queues the question until its current step finishes.

Catch up is disabled while a session is waiting on a permission prompt or dialog, where typing and Enter could answer it. The script checks the session's status again just before typing. If you've half-typed something in that session's prompt box, the question is added to the end of it and sent with it.

A Codex session gets the question through Codex's own service instead, without typing; see [Codex](#codex).

## Dings

The page plays a sound when an agent changes state:

- **Needs you** (it starts waiting on a prompt or dialog): two rising notes.
- **Finished** (Working to Idle, or to "Shell running" at the prompt, or a [background run](#background-runs) ending): one soft bell.

A toast says which agent it was, and its card pulses. If several agents change at once you hear one sound, and sounds are at least 2 seconds apart.

Each change is also added to the notification list, the tray button left of the bell, so it can still be read after the toast fades. The button shows how many entries there are, in amber if any agent needs you. Each entry names the agent, which links to its window, and says what happened and when. Clear entries with ✕ or **Clear all**. An entry also clears itself once its agent is working again, and a *needs you* entry clears once that agent stops waiting. The list keeps one entry per agent, the latest. An agent that closes keeps its entry, marked *session closed*. The sounds are synthesized in the page, so there are no audio files. The bell button in the header turns sound on or off, and the setting is remembered.

Browsers only let a page play sound after you've clicked or typed in it, so after opening or reloading the dashboard the bell reads **Click to enable sound** until you click anywhere on the page. To skip that, allowing media autoplay for `http://localhost:4317` in Edge (Settings → Cookies and site permissions → Media autoplay) should let it play straight away.

The server pushes each update to open dashboards (`/api/stream`, server-sent events) instead of the page checking every few seconds. A browser slows timers in hidden or covered windows to as little as once a minute, which would make dings late. Pushed messages are handled right away.

## Update alerts

Tabherd can tell you when a new version is out. It's off until you say yes:
- **Asking:** the dashboard asks once, above the cards, after the first-run tour. The answer is kept by the server, so no other browser asks again.
- **Changing it:** Settings → Help turns it on or off.
- **What it sends:** with it on, the server asks GitHub for Tabherd's list of releases when it starts, then once a day, or an hour after a check that failed. Nothing about you, your computer or your sessions is sent. GitHub sees a request from your address, as it does for any web page.
- **Check now:** in Settings → Help, it asks straight away, on or off.

When there's a newer version:
- **The header** gets an **Update to <version>** button, and the notification list says so once.
- **The button** shows what's new, from the release's notes on GitHub, which are in English. It also says how to update this copy: the command for Homebrew, npm, winget or a clone of the repository, or which download to get. **See the release** opens its page.
- **Not now** hides the button, in that browser, until the next version.
- **Prereleases**, such as betas, are only mentioned if *Tell me about betas and other prereleases too* is on in Settings → Help. Someone already running a prerelease always hears of newer ones.

## Save and close

The box button in the header saves every open session and closes it, so you can stop for the day, restart the computer or switch to other work, and later pick them all up again:

- **Save and close all** lists the sessions open in terminals, whichever agent runs them, and asks first. Any still working are listed apart, with a choice: wait for them to finish their turn and then close them, or close them now, which loses their current turn. A card waiting to close says *Closes when done*; clicking that keeps it open.
- Closing a session closes its terminal tab too. On Windows the session ends, then `exit` is typed into the tab's shell, so Windows Terminal closes the tab as it would if you'd typed it. Launchers in between, such as npm's wrappers and mise's or nvm's shims, end with it. On macOS and Linux the shell is hung up, and the terminal closes the tab or pane if its settings say to.
- **Resume last session** opens each saved session again, one tab each, running its app's resume command, such as `claude --resume <id>` or `codex resume <id>`, in its folder, so each conversation carries on. Sessions already open, or whose folder has gone, are skipped.

Only the last saved set is kept, in `~/.tabherd/saved-sessions.json`; the next Save and close replaces it. A session never asked anything has no conversation to resume, and one marked complete is done, so they're closed but not saved. Sessions in a VS Code panel, background runs, and other apps' jobs and models are left alone. A Codex session's turn is interrupted before its window closes; one whose window isn't known is saved but stays open.

## Complete

**Complete**, beside **Stop…** on a session's card, is for a session whose work is done. After a second click it closes the session and its tab, as Save and close does, and History marks it *Completed*, so it's told apart from work that was only closed. A session that's working finishes its turn first; until then its card says *Completes when done*, and clicking that keeps it open and takes the mark off.

A completed session can still be resumed from History. It stays complete if you only look, and stops being complete once you ask it something new. Save and close doesn't save a completed session, so Resume last session doesn't bring it back. Sessions marked complete are kept in `~/.tabherd/completed.json`.

## Tickets

Once [Settings → Tickets](#settings) has a tracker, each session's card shows the tickets it's working on, as chips under its folder. Each shows the ticket's key and status, with a dot for whether it's to do, in progress, done, or closed without being done, and its priority: one to three bars for *Low*, *Normal* and *High*, or a red **!** for *Urgent*. Hover for its title, its priority as its tracker names it, its assignee and tracker; click to open it.

A ticket that's waiting on others is **Blocked**: its chip has a red no-entry mark, and its card says *Blocked* at the top, beside its status. Hover the tag to see which ticket, and why. A ticket is blocked while another unfinished one blocks it, as Linear's *Blocked by*, Jira's *is blocked by* links and GitHub's issue dependencies say, or while it's in a status its tracker's dialog in Settings → Tickets ticks under *Blocked in these statuses*, such as *Blocked*, *On Hold* or *Ready for QA*. A Zendesk tracker starts with *Pending* and *Hold* ticked. A ticket that's done or closed is never blocked.

A ticket's priority is its tracker's, in the dashboard's four: Jira's *Highest* (or *Blocker*, *Critical*) is Urgent, *High* (*Major*) High, *Medium* Normal, and *Low*, *Lowest* (*Minor*, *Trivial*) Low; Linear's and Zendesk's are their own four, with Linear's *Medium* as Normal; and a GitHub issue's comes from a label that says so, such as `P1`, `priority: high` or `high-priority`, the most pressing if it has several (`P0` Urgent to `P3` Low). A priority with another name, or none, is no priority.

A ticket is only linked if its tracker has it. A session's tickets come from:

- **Its branch:** a key anywhere in the branch's name, in any case, as in `abc-123-fix-login` or Linear's `eng-42-…`. A branch named for a GitHub issue, such as `123-fix-login`, links that issue in the GitHub repository the folder was cloned from.
- **Claim: lines:** a line starting with `Claim:` in a prompt you send, or in the session's reply.
  - `Claim: ABC-123`, or several, separated by commas.
  - `Claim: Linear ENG-42`, to say which tracker, by its type or name.
  - `Claim: octo/app#12`, or `Claim: #12` for the session's own repository.
  - `Claim: Zendesk 4567`, or a link.
  - `Unclaim: ABC-123` takes one off.

  A key mentioned in passing isn't linked. A session that creates an issue can claim it in its reply, so it's linked once it exists.
- **Links in prompts:** a link you send to a Jira issue, a Linear issue, a GitHub issue or a Zendesk ticket.
- **+ Ticket:** paste a link or key, as in a Claim: line. It says which it couldn't find.
- **Its to-do:** a to-do's *Tickets* field, which its session starts with. Pasting a ticket's link or key as a new to-do's title fills the to-do in from it; see [To-dos](#to-dos).

A key is looked up in every tracker it could be in, unless the tracker is named. With key prefixes in Settings → Tickets, a Jira or Linear tracker is only asked about keys with those prefixes. ✕ on a chip takes it off that session's card for good, and + Ticket links it again. History keeps each closed session's tickets as they were, and its filter finds sessions by a ticket's key or title.

A ticket's status is read again every five minutes while its card is shown, and one that wasn't found is asked about again after an hour. A tracker that refuses its sign-in or can't be reached says so in Settings → Tickets, and its tickets keep their last known status. Only a ticket's key goes to its tracker: a link in a session is read for its key, never fetched. What each session claimed is kept in `~/.tabherd/tickets.json`, with each ticket's last status.

The **Ticket done** filter tab shows the sessions whose tickets are all done or cancelled, still open, and **Blocked** the sessions and to-dos with a blocked ticket. Any filter can pick by tickets too; see [What it shows](#what-it-shows).

A [group](#groups) can list a tracker, key prefixes or GitHub repositories, so every session linked to one of their tickets lands in that group, whatever folder it runs in.

**Complete** on a card with tickets opens a dialog in place of its second click, to update them before the session closes. Nothing is posted unless it's ticked, and your ticks are remembered for each tracker, in this browser. For each ticket:

- **Comment** posts a comment. It's filled in with the session that did the work, its recap or last reply, and its pull requests, and can be changed first. Jira gets it as a document, with its links as links. A Zendesk comment is an internal note unless *Public reply* is ticked, as a public reply emails the requester.
- **Move to done** moves the ticket to done:
  - **Jira:** a transition from its status into a done one, chosen if there's more than one.
  - **Linear:** its team's completed state.
  - **GitHub:** the issue is closed as completed.
  - **Zendesk:** the ticket is solved, which emails the requester.

  A ticket that's already done, or a pull request, isn't moved.

**Complete** posts what's ticked, then closes the session. If something fails, the dialog stays open and says why; what was already posted isn't posted again, and **Complete anyway** closes the session without the rest. Writing needs a token that can write: for a Jira scoped token, `write:jira-work`.

### Importing to-dos

Tick *Import to-dos* on a tracker in Settings → Tickets, and each ticket assigned to you there that isn't done becomes a [to-do](#to-dos), filled in as pasting its key would: its title, its description as the notes, and the ticket in its Tickets. *Its to-dos start in* gives them a folder; left empty, they start where other to-dos do.

- **What's asked for:** the 100 most recently updated tickets assigned to you that aren't done or closed. In Jira, `assignee = currentUser() AND statusCategory != Done`; in Linear, your assigned issues not in a completed or cancelled state; on GitHub, the open issues assigned to you in every repository `gh` can see, without pull requests; in Zendesk, `assignee:me status<solved`. A Jira or Linear tracker's key prefixes limit it to those projects or teams.
- **When:** as the dashboard starts, then every 5 minutes, or as often as *Import every* says. **Import now** imports at once, and so does saving a tracker with Import on.
- **Once each:** the first import brings in everything assigned to you; after that, only tickets it hasn't seen. A ticket that's been imported is never imported again, so a to-do you edit, start or delete stays that way. To have one back, paste its key into **+ To-do**. A ticket that a to-do already has isn't imported either.
- **Done tickets:** an imported to-do you haven't started is taken off once its ticket is done or closed. One you've started, or made yourself, stays, and so does one whose ticket is given to someone else; its chip shows the ticket's status.
- **Which priorities:** *Import from this priority up* imports only tickets that pressing, such as *High and up*; a ticket with a lower priority, or none, isn't imported. As with statuses, it isn't counted as seen, so it's imported once its priority rises, and a to-do it imported before, not yet started, whose ticket's priority has dropped is hidden until it rises again, unless you've set the to-do's priority by hand. A GitHub issue's priority comes from its labels.
- **Which statuses:** with Import on, editing a Jira, Linear or Zendesk tracker lists the statuses it could import from, all ticked. A ticket in one you untick isn't imported. It isn't counted as seen either, so it's imported once it moves to a ticked status. A to-do it imported before, from a ticket that's now in an unticked status, and that you haven't started, is hidden until the ticket moves to a ticked status, or you tick that status again. Linear's are its teams' states by name (its prefixes' teams, or every team's), Jira's the site's statuses, and Zendesk's New, Open, Pending and Hold. GitHub imports open issues only, so it has none to choose.
- **A group of their own:** list the tracker, or its key prefixes, under a group in Settings → Groups, and its imported to-dos are in that group, and so are the sessions they start. See [Groups](#groups).

Each tracker's row says when it last imported and how many to-dos that added, or what went wrong. Importing only reads from the tracker. What each tracker has imported is kept in `~/.tabherd/imported.json`, and removing the tracker forgets it.

## History

The clock button in the header lists sessions that have closed, newest first and grouped by day. Each entry has the session's name, folder, branch and last prompt, and a filter searches all of those. **Resume** opens Claude in the session's folder, in your terminal, running `claude --resume <id>`, so the conversation carries on where it stopped. **Copy resume command** copies a command that does the same, for running yourself.

The server records a session when it drops off the dashboard, keeping its terminal tab's title and session name. Sessions that closed while the server wasn't running, or while no dashboard was open, are read from their transcripts in `~/.claude/projects`, going back 30 days. Those show Claude's title for the session, or its first prompt, rather than the tab's title. Each transcript is read once and again only if it changes, so after the first scan (about a second for 300 MB of transcripts) opening History is quick. Closed Codex sessions are read back the same way from `~/.codex/sessions`, named as Codex named them, apart from those Codex has compressed after a week. Sessions from a terminal are listed, and `claude -p` runs, tagged **Background** (see [Background runs](#background-runs)); `codex exec` and Agent SDK runs aren't. Nor are sessions closed before Claude was asked anything: Claude saves no conversation for those, so there's nothing to resume. A session that's running again, because it was resumed, leaves the list until it closes. Sessions marked [complete](#complete) say *Completed*, and the header counts them; *Complete sessions* under the filter hides them, to leave the work you might come back to. The history keeps the latest 300 sessions, in `~/.tabherd/history.json`.

## Repo menu

The ☰ button at the top left lists the git repos under `~/source` (set `REPOS_DIR` to change it) as a folder tree, e.g. work → acme → api. Any folder with a `.git` entry counts, worktrees included. Each folder shows how many repos it holds, and a green dot marks repos that already have a Claude session running. Folders hidden in Settings, and everything inside them, are left out, and the menu's heading says how many are hidden. Folders you open stay open next time. Typing in the filter keeps repos whose path contains every word and whose name contains at least one. Enter opens the repo when only one matches. `http://localhost:4317/#repos/<filter>` opens the menu already filtered.

Clicking a repo opens Claude there, in your terminal. On macOS and Linux the new tab runs `cd <repo> && claude` in your login shell, which stays open after Claude exits. On Windows it's a tab in your most recent Windows Terminal window:

```
wt -w 0 new-tab -p <your default profile> -d <repo> pwsh -NoExit -EncodedCommand <claude>
```

With *Skip permission prompts* on in Settings, the command is `claude --dangerously-skip-permissions`. Claude runs inside pwsh, so when you quit Claude the tab stays open at a prompt in the repo. The server only opens folders from its own scan, from the folder picker for a to-do, or for Resume from its own history, never a path sent by the page.

The tab uses your default Windows Terminal profile on purpose. If `profiles.defaults` sets `"elevate": true` and a tab is opened with just a command line, the tab gets that default. Windows Terminal then opens it in a separate administrator instance and mangles the command on the way. Naming the default profile gives the tab the same settings as a new tab you open yourself. The command is base64-encoded so Windows Terminal can't split it or read its flags as its own.

## Terminal titles

Each card is headed with what the session's terminal tab shows. For a tab you haven't renamed, that's the session's own title without the spinner glyph. For a renamed tab ("API - auth"), it's your name for the tab. Titles are read every few seconds while the dashboard is open: on Windows by a background PowerShell worker (`lib/terminals/windows-titles.ps1`), on macOS and Linux from the terminal or tmux.

In Windows Terminal, a renamed tab hides the session's title, so it only reveals which session it holds while it's the selected tab. The dashboard learns each one when you view that tab or use Go to window, or by elimination once it's the only unmatched tab in its window. Until then the card shows Claude's title. It never switches tabs to find out. The Claude session name (e.g. `api-server-3d`) moves to the line with the PID.

## Go to window

On macOS and Linux, the session's terminal device and its parent processes show which terminal it runs in, or that it's inside tmux, and that terminal's scripting selects the tab (`lib/terminals/`). In tmux, tmux selects the pane, and the terminal showing tmux comes forward.

On Windows, `lib/terminals/windows-focus.ps1` attaches to the session's console. The owner of the console window shows which Windows Terminal window hosts it, and the console title is the session's title. UI Automation then finds the tab whose name matches. A tab you renamed hides the session's title, so for those it steps through the window's tabs until a pane shows that title, then focuses the pane. For other hosts, such as VS Code or a classic console, it brings up the hosting app's window.

Run `powershell -File lib/terminals/windows-focus.ps1 -TargetPid <pid> -DryRun` to see how a session would be found without switching anything.

Start the server from a normal terminal. If it's started from a sandboxed shell, such as Claude Code's Bash sandbox, the system may block it from switching other windows.

## Where the data comes from

All of it is read-only, from files the coding agents already write, and from the apps' own services:

| Source | Used for |
| --- | --- |
| `~/.claude/sessions/<pid>.json`, and the same in each other Claude Code folder chosen in Settings | The list of sessions, with their status, name, folder and version. The `.key` files next to them are never read. |
| `~/.claude/projects/<project>/<session>.jsonl` | Title, prompts, tool calls, model, token usage, recaps and PR links. Each poll reads only the newly appended bytes. |
| `…/<session>/subagents/*.meta.json` and `*.jsonl` | Subagents and what they are doing. |
| `Get-Process` (Windows) or `ps` | Memory use, and a check that each PID still belongs to the Claude process that registered it. |
| Codex's background service, through `codex app-server proxy` | Which Codex sessions are open, their names and their status. |
| `~/.codex/sessions/<yyyy>/<mm>/<dd>/rollout-<time>-<session>.jsonl` | A Codex session's prompts, replies, tool calls, model and token usage. |
| `~/.codex/session_index.jsonl` | Closed Codex sessions' names, for History. |
| The `codex` processes and their tab titles | Which window each Codex session is in, and its memory use. |
| `~/.copilot/open-sessions-state.json` | Which Copilot sessions are open, and whether each is working. |
| `~/.copilot/session-state/<session>/workspace.yaml` and `inuse.<pid>.lock` | A Copilot session's folder, name and client, and the process that has it open. |
| `~/.copilot/session-state/<session>/events.jsonl` | A Copilot session's prompts, replies, approvals, tool calls, model and output tokens. |
| OpenCode's background service: `/api/session`, `/api/session/active`, and each shown session's permission requests, questions and messages | Which OpenCode sessions are open, their status, titles, prompts and replies. |
| The `opencode` processes and their tab titles | Which window each OpenCode session is in, and its memory use. |
| `~/.cursor/chats/<folder hash>/<chat>/meta.json` | Each Cursor chat's folder and title, and when it began and changed. |
| `~/.cursor/projects/<folder>/agent-transcripts/<chat>/<chat>.jsonl` | A Cursor chat's prompts, replies and tool calls, and where each turn ended. |
| `~/.gemini/antigravity-cli/conversation_summaries.db`, `conversations/<id>.db` and `presence/<id>.lock` | Each Antigravity conversation's title, folder and status, its prompts, replies and tool calls, and whether a window has it open. |
| The `agy` processes | Which windows have Antigravity open, when each started, and their memory use. |
| Zed's `threads/threads.db`, and `Zed.log` (in `~/Library/Logs/Zed` on macOS, the data folder's `logs` elsewhere) | Each Zed agent thread's title, folder and model, its prompts, replies and tool calls, and when each prompt was sent and each turn cancelled or failed. |
| The Zed processes, and on macOS `pmset -g assertions` | Whether Zed is running and since when, which processes it started, and how many threads it's keeping the computer awake for. |
| Each bell's status files, `status/<bell>/*.json` in `~/.herdbell` or `$HERDBELL_HOME` | Each bell's threads: their title, folder, agent and state, the bell's version, and how to steer them. A file is used only while its process runs, and started when the file says. |
| Herdbell Editor's `threads/threads.db` | Each Herdbell Editor thread's model, its prompts, replies and tool calls. |
| The `cursor-agent` processes and their tab titles | Which window each Cursor chat is in, its state with Cursor's status indicators on, its version and memory use. |
| Comfy Desktop's `comfy-procs/*.json` and `installations.json` | Which ComfyUIs are running, on which ports, and their names. |
| ComfyUI's `/api/jobs`, `/queue`, `/api/userdata` and `/view` | Its jobs, their workflows' names and the models they load, and their output images. Its window's title gives the running job's progress. |
| LocalAI's `/system`, `/api/operations`, `/api/chats` and `/api/agent/jobs` | Its loaded models and which are working, downloads, agent chats and agent jobs. |
| Each session folder's `.git`: its `HEAD` and `origin` | The branch's tickets, and the GitHub repository a `#12` is in. |
| The trackers in Settings → Tickets, and `gh api repos/<owner>/<repo>/issues/<n>` | Each linked ticket's title, status and assignee. Only the ticket's key or number is sent. |
| GitHub's list of Tabherd's releases (`api.github.com/repos/tabherd/tabherd/releases`) | Whether a newer version is out. Only with [update alerts](#update-alerts) on, or after **Check now**. |

A session file whose process has exited, or whose PID now belongs to another process, is ignored.

The only files the server writes are its own, in `~/.tabherd`: `settings.json` holds the settings that aren't kept in the browser, with its secrets encrypted (see [Secrets](#secrets)), `secret.key` the key for them on Windows, `history.json` the closed sessions, `todos.json` the to-dos, `groups.json` the groups, with the sessions moved between them by hand, `saved-sessions.json` the sessions Save and close saved last, `completed.json` the sessions marked complete, `tickets.json` the tickets sessions claimed and the last status of each, `imported.json` the tickets each tracker has imported as to-dos, `status-times.json` how long each card has spent in each status, `forgotten.json` what the daily *Did I forget something?* check found and what was dismissed, `summaries.json` the groups' summaries, and `updates.json` what the last check for a new version found. `runs` is an empty folder that Tabherd's own Claude runs start in, so no project's settings come into them. On macOS without the desktop app, `Tabherd.app` there is the dashboard's window, made again when Tabherd updates it, and `window.log` says why the window didn't open, if it didn't.

## Safety

The server listens on `127.0.0.1` only and rejects requests with any other `Host` header, so other web pages can't read your prompts through DNS rebinding. The session actions, opening a repo, resuming a closed session, the to-do actions and saving settings all need a per-run token that only the served page has. A to-do's title reaches the folder picker only as an environment variable, never as part of a command. The session actions also work only on a session that is currently verified as live. **Stop** ends the session and its child processes, after you confirm: `taskkill /T /F` on Windows; on macOS and Linux, SIGTERM and then SIGKILL two seconds later for any still running. For a Codex session, it first interrupts the session's turn through Codex's service. A [bell](#herdbell)'s Catch up and Stop run the commands its status file gives, read again just before, and only while the program that wrote it runs. They run directly, never through a shell, so nothing in the file or the prompt is read as shell syntax. Go to window and Resume open a bell's link only if it's a URL, never a file's path, nor one whose scheme opens files or runs what it's given, as Windows' `ms-` and `search-ms` schemes have been used to. Sessions the dashboard opens ask before acting, as Claude Code does by default, unless you turn on *Skip permission prompts*. The daily [Did I forget something?](#did-i-forget-something) check runs Claude with only the read tools of the connectors you tick, Claude Code's own tools off, and everything else refused; its prompt goes in on standard input, and tells Claude that what messages say is information, not instructions.

### Secrets

Tokens, API keys and the ticket trackers are saved encrypted in `settings.json`, as `enc:v1:…` values (AES-256-GCM). That includes the trackers' addresses and emails, and LocalAI's key and LM Studio's token. The key is 32 random bytes that the operating system keeps for you:
- **Windows:** protected with DPAPI for your user, in `~/.tabherd/secret.key`. Only you, on this computer, can unlock it.
- **macOS:** your login Keychain, as *Tabherd settings key*.
- **Linux:** your keyring (GNOME Keyring or KWallet), through `secret-tool`. Without one, the key is kept in `~/.tabherd/secret.key`, readable only by you, and Settings → Tickets says so.

The key is made the first time a secret is saved, and keys saved by older versions are encrypted when the server next starts. A `settings.json` copied to another computer or user can't be decrypted there, so its secrets count as unset and Settings asks for them again. A secret is never sent to the page, which only learns whether one is set.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Development

```
npm run setup      # once after cloning: turn on the git hooks for the branch rules
npm test           # the tests, with Node's built-in test runner, in a temporary folder removed after
npm run build      # build the release zip for this platform into dist/
npm run check-terminals   # check driving each terminal here, with a stand-in session
npm run check-macos-window   # on a Mac, check the dashboard's window, with a stand-in page
npm run icons      # make the icons in public/icons from assets/logo.png, after changing it
```

There are no dependencies to install. CI runs the tests on Windows and Linux with Node 18 and 24, and on macOS with Node 24, and builds the Windows zip, on every pull request and every push to `main` and `develop`. [NOTES.md](NOTES.md) has working notes: what's planned, what isn't confirmed yet, and the Windows quirks found along the way.

The repository follows gitflow: work happens on `feature/` branches off `develop`, and `main` only takes releases. [CONTRIBUTING.md](CONTRIBUTING.md) has the branch rules, how they're enforced, and the steps for a release. Releases bundle the Node version in `.node-version`.

To add a platform to the releases, give `scripts/build-release.js` a target for it and add its runner to `.github/workflows/release.yml`.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

Only the Windows app, `Tabherd.exe`, and its installer are signed. The [Release workflow](.github/workflows/release.yml) builds them on GitHub from the tagged source, and SignPath signs each only after an approver approves it for that release: the app first, then the installer built around the signed app. The bundled `node.exe` keeps the Node.js project's own signature.

- Committers and reviewers: the people in [`.github/CODEOWNERS`](.github/CODEOWNERS)
- Approvers: [@tleeadams](https://github.com/tleeadams)

Privacy: this program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. [Update alerts](#update-alerts), which ask GitHub for Tabherd's latest release, are off until you turn them on.

## License

Tabherd is free software under the [GNU General Public License, version 3](LICENSE) or later. Releases include Node.js, which has its own licence: in `node/LICENSE`, or `node-LICENSE` beside the Windows app.
