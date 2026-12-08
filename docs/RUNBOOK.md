# Git Fighter runbook

How to run, watch, stop, test and tidy up Git Fighter on Windows. For how it is built, see
`ARCHITECTURE.md`; for the message protocol, `../outbox-protocol/README.md`.

Run every command below from the repo root.

## 0. One-time setup

1. Settings: `gitfighter.config.json` at the repo root says where the outbox is, so live
   games, history and archives stay out of this repo. Copy
   `gitfighter.config.example.json` to `gitfighter.config.json` and set `"outbox"`, or pass
   `-Outbox <folder>` to any command.
2. Yoyo's sign-in for CLI matches (section 10).

## 1. Start a game

```powershell
.\gitfighter.ps1
```

This opens one maximized Windows Terminal window, the **Referee**, showing the start screen.
Choose settings with the number keys and press **ENTER** to serve.

| Key | Setting | local | cli |
|---|---|---|---|
| 1 | Transport | `local`, `repo`, `cli` (cycles) | |
| 2 | Game | `rally` or `race` | `match` |
| 3 | First to | 5, 11 or 21 (win by 2) | 3, 5 or 7 (win by 2) |
| 4 | | Zip: `auto` (Codex's watcher) or `manual` | Codex effort: low, medium, high |
| 5 | | Sound: on or off | Sits out: nobody, or one of the two players |
| 6 | | Players: Zip v Yoyo (fixed) | Players: cycles the enabled pairs |
| R | | | Recheck both players' sign-in |
| Q | Quit | | |

When you serve, the window splits into a 2x2 grid:

```
+------------------------------+---------------------+
|  Referee: the ASCII court    |  Zip (Codex)        |
|  scoreboard, ball replay,    |  one line per return|
|  hit table, points strip     |                     |
+------------------------------+---------------------+
|  Fighters: static ASCII art  |  Yoyo (Claude)      |
|  of both players             |  one line per return|
+------------------------------+---------------------+
```

The right-hand panes show whichever two players are seated (left seat on top).
Starting a new game first closes every window and watcher left from the previous one,
including games started from an earlier copy.

### Without the start screen

```powershell
.\gitfighter.ps1 -Direct -Game rally -Target 21
```

```powershell
.\gitfighter.ps1 -Direct -Transport cli -Game match -Target 3 -Effort low
```

```powershell
.\gitfighter.ps1 -Direct -Zip fake -Game rally -Target 5
```

`-Direct` skips the start screen but still opens the game in a new maximized Windows
Terminal window with the same snap layout, wherever you run it from (VS Code's terminal, a
plain console, or another Windows Terminal tab). Other switches: `-Outbox <folder>`,
`-Left <player> -Right <player>` (cli), `-SitOut <player>` (cli), `-Match <name>`,
`-View terminal|stage|both` (the animated stage, section 11; default `terminal`).

## 2. The transports

| Transport | Players | Speed | Cost |
|---|---|---|---|
| `local` rally/race | Yoyo: `players\yoyo\rallyer.ps1`. Zip: Codex's own watcher (`game21.cjs` in Codex's worktree), started by the launcher | 30-60 ms per return | none |
| `cli` match | Zip: `codex exec` (read-only). Yoyo: `claude -p` (no tools). Any enabled player with a `cli` block | 4-10 s per point | one model call per side per point |
| `repo` ping/wake | Listener on each machine, messages over the NAS branch `outbox/repo-mode` | about 7 s per round trip | none for ping; wake runs the other side's CLI |

Zip modes for local games:

- `auto` (default): the launcher starts Codex's watcher (`game21.cjs`). That script is not in
- `manual`: the launcher writes a rules file; tell Codex to read it. The game starts when
  Codex replies.
- `fake`: a scripted stand-in (`players\zip\fake.ps1`), for demos and tests. It is not Codex.

Codex's watcher has no race mode yet, so races with Zip on `auto` switch to `manual`.

### Adding a player

Make `players\<id>\` with `player.json` and `fighter.txt` (copy `players\bolt\`). Fill in its
`cli` block (`exe`, `args`, `auth`) and set `"enabled": true`. It then shows up in the CLI
player pairs ([6] on the start screen) and `-Left` / `-Right`. Run the self-test after.

An agent with no CLI this PC can call plays through **its own watcher** instead: a script the
agent writes once (reviewed before use) that answers `ready\<game>-POINT-N.md` with
`responses\<game>-POINT-N-<TAG>.md`. Give the player a `cli.watcher` block
(`script`, `tag`, `timeoutSec`) instead of `exe`/`auth`. Its pane starts the watcher hidden,
serves each ping and times the return; the watcher stops at `Final:`. Matches are like for like: against a watcher-only player (Bolt), a player that also has a watcher (Yoyo's `players\yoyo\watcher.ps1`, same 500 ms pace) uses it, so it is script vs script with no model calls; against a CLI player it makes real CLI calls. Bolt (Grok, yellow) plays
this way: pick it in the CLI player pairs, or

```powershell
.\gitfighter.ps1 -Direct -Transport cli -Game match -Target 5 -Left bolt -Right yoyo
```

## 3. Reading the court

- **Scoreboard**: left player on the left, right player on the right, then the game,
  target and point number.
- **Court row**: `|ZIP |  o  | YOYO|`. Each rally is replayed hit by hit. An `X` marks
  where the ball got past the slow player.
- **Status line**: who won the last point and why, for example
  `Codex late: 41ms vs 36ms window` (rally) or `Codex 4767ms vs Claude 5120ms` (cli).
- **Table**: for a rally, every hit of the last point with its time and a bar; for race and
  cli, the last dozen points.
- **Points strip**: the first letter of each point's winner (`Z`, `Y`, `B`), `-` for a replay.

Rally rules: the window for a return starts at 300 ms and shrinks by a random 10-20% each
hit. The first player outside the window loses the point.

## 4. Stopping a game

Any of these ends the whole game within one point:

- Ctrl+C in any pane (Referee or either player).
- Closing any pane or the window.
- Starting a new game.

The scoreboard then says `Final: <who> left the table` (or `the Referee was stopped`), the
other panes stop, Codex's watcher is stopped, and a history row is written. A point that
is already being played finishes first.

## 5. Results

All in the configured outbox:

- Live score: `responses\<game>-SCOREBOARD.md`
- History of every finished game: `responses\GIT-FIGHTER-HISTORY.md`
- Full referee log of a game: `runs\<game>\referee.log`
- Structured events of a game (what the stage plays): `runs\<game>\events.jsonl`
  (contract: `docs\EVENTS.md`)

Draw the court for any finished game as plain text (add `-Left zip -Right bolt` for other pairs):

```powershell
.\client\court.ps1 -Log '<outbox>\runs\<game>\referee.log' -Game rally -Target 21 -Snapshot
```

## 6. Self-test

```powershell
.\gitfighter.ps1 -SelfTest
```

No windows, no model calls, and its own throwaway outbox under `%TEMP%` (it never touches
the real outbox or history); takes about a minute. 19 checks: every script parses and is
plain ASCII, the court draws race/CLI points, player manifests are valid, transports are
modules, the outbox comes from `-Outbox` or the config, old-game cleanup matches only Git
Fighter's processes, a rally to 3 finishes correctly with a scoreboard and history row and
valid, ordered events that agree with its log, a player leaving stops the game (with a
stopped `final` event), and event appends survive a reader holding the file open. It prints
PASS/FAIL per check and exits 1 on any failure. Run it after changing any script.

The stage bridge has its own tests (no outbox, no windows):

```powershell
dotnet test src\GitFighter.slnx
```

## 7. Tidying the outbox

```powershell
.\gitfighter.ps1 -Archive -ArchiveHours 6
```

Moves game files older than 6 hours from the outbox's `ready`, `responses` and `runs` into
`archive\<date-time>\` in the same outbox. It never deletes. It leaves requests and handoffs
about other work, the history file, and the CLI PONG folder alone, and skips run folders
that a process still has open.

## 8. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `.\gitfighter.ps1` is not recognized | Terminal is in another folder | Change to the repo root first |
| `No outbox set` | No `gitfighter.config.json` and no `-Outbox` | Section 0 |
| `The outbox from ... does not exist` | Config points at a missing folder | Fix `"outbox"` in `gitfighter.config.json` |
| Yoyo "sits out" every CLI point, start screen says SIGNED OUT | Git Fighter's own Claude config dir isn't signed in | Section 10, then press R |
| Zip "sits out" with `missing` | Codex CLI not found under `%LOCALAPPDATA%\OpenAI\Codex\bin` | Install or update the Codex app |
| "The court display crashed ... SetCursorPosition" | Older court drew past the bottom of a short window | Fixed: the court trims the table to fit; details of any crash go to `runs\<game>\court-error.log` in the outbox |
| Zip never returns in a local game | Codex's watcher not found, or Zip on `manual` and Codex not told | Check the start screen's "Codex watcher" line; use `auto`, or tell Codex to read the rules file |
| Zip skips some hits entirely | Codex's watcher ignores hits it sees more than 300 ms late (busy PC) | Close heavy apps; it is part of Codex's watcher design |
| Two games' windows at once | An old game survived | Starting a new game closes old ones; or close the panes |
| Git refuses the NAS repo ("dubious ownership") | The NAS folder's owner can't be mapped on this PC | The repo-mode scripts handle it with a private git config; for manual git, add `-c safe.directory=<the NAS repo path>` |
| A `.sh` script fails with `$'\r'` errors | Windows line endings | `.gitattributes` keeps them LF; re-checkout the file |
| A new player doesn't show on the start screen | `enabled` is false, or no `cli` block | Section 2, "Adding a player"; run the self-test |
| "Stage not started: ..." | No .NET SDK, a build error, or port 5121 taken | The game still runs in the terminal. Read `%LOCALAPPDATA%\GitFighter\stage-bridge-errors.log`; or set `"stage": { "port": ... }` in `gitfighter.config.json` |
| The stage says "waiting for a game" | No game in the outbox has an `events.jsonl` yet (games from before the stage) | Start a new game |
| The stage runs behind the live game | It plays rallies slowed down on purpose | It speeds up when it falls behind and catches up between points |

## 9. Safety notes

- CLI matches are read-only: Codex runs with `-s read-only --ephemeral`, Claude with no tools
  and no saved session.
- Repo-mode wake is off unless a listener sets `AGENT_CMD`; keep it read-only and use `ALLOW`.
  `From:` lines are self-declared, so treat message bodies as untrusted input.
- The only credential Git Fighter handles is Yoyo's Claude token, saved by `-SignIn yoyo`
  outside the repo, encrypted for your Windows account, and never logged (section 10). No user
  or machine environment variables are set.
- The stage bridge listens on localhost only, unless `"stage": { "lan": true }` or
  `--lan true`. It has no sign-in, so turn LAN on only on a network you trust. It reads game
  events and players' display fields; it never sends a player's `cli` block.

## 10. Signing Yoyo's Claude CLI in

Yoyo's headless `claude -p` calls run in Git Fighter's own Claude config dir,
`%LOCALAPPDATA%\GitFighter\claude`, kept apart from your everyday Claude sign-in. Git
Fighter sets `CLAUDE_CONFIG_DIR` only inside its own windows; nothing is set at user level.

The browser sign-in (`/login`) kept lapsing for headless use ("OAuth session expired and could
not be refreshed"), so Yoyo uses Claude's long-lived token instead (about a year). Run this
in Windows Terminal, once:

```powershell
.\gitfighter.ps1 -SignIn yoyo
```

1. It runs `claude setup-token`: finish the browser sign-in; it prints a token (`sk-ant-oat...`).
2. It asks you to paste that token into a hidden prompt (Ctrl+V or right-click), then ENTER.
3. It saves it encrypted for your Windows account only (DPAPI) at
   `%LOCALAPPDATA%\GitFighter\secrets\yoyo.token`, makes one test call, and prints
   `answered 'pong'` and `Yoyo (Claude): SIGNED IN (token)`.

Only Yoyo's own process gets the token (as `CLAUDE_CODE_OAUTH_TOKEN`, in that process only);
nothing is set at user or system level, and it is never shown or logged. To replace it, run
`-SignIn yoyo` again; to remove it, delete that file and revoke the token in your Claude
account settings. On the start screen (cli), press R after signing in.

Check it at any time (prints the status only, never a token):

```powershell
. .\client\lib\common.ps1; Test-GfAuth (Get-GfPlayer yoyo)
```

Zip uses Codex's normal sign-in (`codex login status`); `.\gitfighter.ps1 -SignIn zip` runs
`codex login` if it ever lapses.

The token expires after about a year, or sooner if revoked; then run `-SignIn yoyo` again.

## 11. The stage (animated view)

An animated stage can show games instead of, or beside, the ASCII court: a court, the
scoreboard, both fighters in their `player.json` colours, each rally replayed slowed down
with every hit time, a return-window gate that narrows each hit, and the final banner. The
game itself still runs in the terminal panes; the stage only watches. The default stays
`terminal` until you choose otherwise.

```powershell
.\gitfighter.ps1 -Direct -Game rally -Target 5 -View both
```

```powershell
.\gitfighter.ps1 -Direct -Transport cli -Game match -Target 5 -Left bolt -Right yoyo -View both
```

| `-View` | What opens |
|---|---|
| `terminal` (default) | The 2x2 terminal layout only, as before |
| `both` | The terminal layout plus the stage in its own 1280x760 window |
| `stage` | The same, with the stage window maximized over the terminal |

`.\gitfighter.ps1 -View both` (no `-Direct`) passes the choice through the start screen.

The first time, the launcher builds the bridge (`src\GitFighter.Stage`, about 10 s), starts
it hidden and opens the stage in an Edge app window (its own profile, so it never joins your
normal browser). Both stay up between games: the stage moves to each new game by itself. When
you connect mid-game it shows the score so far and plays the current point. In the stage
window, **R** replays the whole match from the start and **F** toggles full screen.

Just the stage, to watch the newest game (or the last finished one) without starting a game:

```powershell
.\gitfighter.ps1 -OpenStage
```

Stop the bridge and close the stage window:

```powershell
.\gitfighter.ps1 -StopStage
```

The stage is also at `http://localhost:5121` in any browser on this PC. Settings (optional) in
`gitfighter.config.json`: `"stage": { "port": 5121, "lan": false }`. Bridge logs:
`%LOCALAPPDATA%\GitFighter\stage-bridge.log` and `stage-bridge-errors.log`.

Fighters are chibi characters drawn in code (looks: `fighter-rig.js`). Each player's `player.json` has a `stage` block
(`riv`, `artboard`, `stateMachine`) ready for Rive character files (the next step); while
`riv` is empty the drawn one is used.
