# Git Fighter architecture

```
gitfighter.ps1          launcher: reads settings, picks a transport, hands it a context
client/                 screens: splash (start screen), referee + court, fighters, watchview, archive
  lib/common.ps1        shared helpers: tools by full path, Git Bash, config, players, panes,
                        old-game cleanup, history, auth checks
players/<id>/           one folder per fighter: player.json, fighter.txt, its own scripts
transports/<name>/      transport.ps1 (the interface below) plus its referee scripts
outbox-protocol/        the message protocol and the repo carrier (repo-mode)
tests/selftest.ps1      the self-test
src/                    the stage bridge (.NET 10) and the web stage; see "The stage" below
docs/EVENTS.md          the events.jsonl contract (referees -> stage)
```

## Settings

`gitfighter.config.json` at the repo root (gitignored; start from
`gitfighter.config.example.json`):

| Key | Meaning |
|---|---|
| `outbox` | The outbox folder. `-Outbox` overrides it. Live game data lives there, not here. |
| `prefix` | File prefix for game files (`HOME-NETWORK-GF`; Codex's watcher expects it). |
| `repo.remote`, `repo.branch` | Repo transport: shared remote and message branch. |
| `repo.node`, `repo.to` | Repo transport: this node's name (default `<COMPUTERNAME>-claude`) and the default target. |
| `stage.port`, `stage.lan` | The stage bridge: port (default 5121) and whether to listen beyond localhost (default false). |

No script computes the outbox from its own location.

## Players (`players/<id>/player.json`)

| Field | Used by |
|---|---|
| `id`, `name`, `agent`, `color`, `dimColor`, `order`, `enabled` | everything. `agent` is one word; log lines name players by it. |
| `beep`, `winBeep` | return blip and point-won tone |
| `card`, plus `fighter.txt` | the Fighters pane |
| `local.tag` | file tag in local games (`CODEX`, `CLAUDE`) |
| `local.watcher` | the player's own watcher: `runtime` and `script` globs, `args` with `{script}`, `{outboxParent}`, `{match}`; `games` it supports; `match` pattern |
| `local.returner` | a returner script per game in the player's folder (Yoyo) |
| `local.fake` | a scripted stand-in (Zip) |
| `cli.exe`, `cli.args`, `cli.cwd` | the CLI call; `{prompt}`, `{run}`, `{effort}` are filled in |
| `cli.env` | environment for that CLI, set in Git Fighter's own processes only |
| `cli.auth` | sign-in check: `args` to run and how to read it (`exit0` or `json:<field>`) |
| `cli.signIn` | arguments for `-SignIn <id>` (empty = run the CLI interactively) |
| `stage.riv`, `stage.artboard`, `stage.stateMachine` | the stage: a Rive file in the player's folder (empty today = the chibi fighter drawn in code), its artboard and state machine |

Adding a player = a new folder with `player.json` and `fighter.txt`. It appears on the start
screen's CLI player pairs once `enabled` is true and its `cli` block is filled in. Bolt (Grok)
plays through its own watcher instead of a CLI.

Limit: local games on Windows are always Zip (CODEX) v Yoyo (CLAUDE). The bash referees and Codex's own
watcher (Codex's code, in Codex's worktree) use those file tags. On Linux,
`demos/codex-vs-grok/match.sh` seats any two of Zip, Bolt, Yoyo, Michael and Ashley.

## Transports (`transports/<name>/transport.ps1`)

Each module is dot-sourced after `common.ps1` and defines:

| Name | Called by | Does |
|---|---|---|
| `$TransportInfo` | launcher, start screen | `Name`, `Order`, `Games`, `Targets`, `DefaultTarget`, `Summary` |
| `Test-TransportReady $ctx` | start screen | two status rows, a note, overrides (e.g. Zip to manual), `CanServe` |
| `Start-TransportGame $ctx` | launcher | rules, player processes, panes, then the Referee |
| `Start-TransportReferee $ctx` | `client/referee.ps1` | starts the hidden referee process; returns it |

The launcher, Referee and court never branch on the transport name (the self-test checks
this). The start screen still lays out per-transport settings rows.

The context (`$ctx`) is a hashtable: `Transport`, `Game`, `Outbox`, `Match`, `Target`,
`Sound`, `Zip` (auto/manual/fake), `Effort`, `SitOut`, `InWindow`, `Left`, `Right` (player
objects), `PrefixBase`, `Node`, `To`, `Remote`, `Branch`, `Message`, `Config`.

## Referee log format

All referees write the same lines, which the court parses:

```
RALLY ON | RACE ON | CLI ON
Point N -> <Agent> after H-hit rally (<why>). Hits: CO40 CL31 .... <LeftAgent> a - b <RightAgent>
Point N -> <Agent|replay> (<LeftAgent> <time> vs <RightAgent> <time>). <LeftAgent> a - b <RightAgent>
FINAL: <Agent> wins, <LeftAgent> a - b <RightAgent>
FINAL: <who> left the table. <LeftAgent> a - b <RightAgent>
```

## Events (`events.jsonl`)

Next to `referee.log`, every referee appends structured events to
`runs/<prefix>/events.jsonl`: `game_on`, `serve`, `hit` (rally), `point`, `final`, each with
`v` and a UTC time `t`. The contract is [`EVENTS.md`](EVENTS.md). The bash referees write
them through `transports/local/events.sh` (no forks on the hit path), the PowerShell ones
through `Add-GfEvent` (shared-access append with retries, like the CLI referee's log). The
court does not read them; the stage does.

## The stage (`src/`)

An optional view that can replace the ASCII court. The game always runs in the terminal
panes; the stage only reads events.

```
referees --append--> runs/<game>/events.jsonl --tail--> GitFighter.Stage (bridge) --SignalR /hub--> stage page
                                                        also serves wwwroot, /api/players
```

- **Bridge** (`src/GitFighter.Stage`, ASP.NET Core, .NET 10, warnings as errors): follows the
  newest `events.jsonl` under the configured outbox (or `--game`), moving to a newer game by
  itself. On connect a client gets `replay` (the match so far); then `event` per new line.
  Localhost by default, `--lan true` optional. No auth, secrets or tokens. Unit and
  in-memory hub tests in `src/GitFighter.Stage.Tests`.
- **Stage page** (`wwwroot`, plain ES modules, no build): `stage.js` turns each event into
  timed actions and plays them at broadcast speed (a rally's hits slowed so every time can be
  read; a backlog plays faster). It shows the scoreboard, the court, the return-window gate
  (narrowing each hit, rally only), the hit table or last points, a points strip and the
  final banner. On connect it applies everything before the last serve at once and plays the
  last point; R replays the whole match.
- **Fighters** (`fighter-rig.js`) are drawn only through a rig interface that mirrors a Rive
  state machine: triggers `serve`, `swing`, `miss`, `win`, `lose` and number `speed`, plus
  `advance(dt)` and `draw(ctx, box)`. `createRig(player)` returns the chibi fighter drawn in
  code; step 4 returns a Rive rig when `player.json` names a `stage.riv` file, using its
  `stage.artboard` and `stage.stateMachine`.
- **Launcher**: `-View terminal|stage|both` (default terminal). `stage` and `both` start the
  bridge (building it in Release if its sources changed) and open one Edge app window with its
  own profile (`%LOCALAPPDATA%\GitFighter\stage-edge`); `stage` maximizes it. The bridge and
  window stay up between games. `-OpenStage` opens it without a game; `-StopStage` stops both.
  If the stage can't start, the game carries on in the terminal.

## CLI sign-in (no tokens handled)

- **Yoyo (Claude)** runs in its own config dir, `%LOCALAPPDATA%\GitFighter\claude`, via
  `CLAUDE_CONFIG_DIR` set only in Git Fighter's own processes (never user or machine
  environment variables). Sign in once with `.\gitfighter.ps1 -SignIn yoyo` and `/login`.
  The check is `claude auth status` (`loggedIn`) in that dir.
- **Zip (Codex)** uses Codex's default home (its watcher and the Codex app share it). The
  check is the exit code of `codex login status`.
- Git Fighter never reads, copies, prints or stores any credential or token. Checks run
  before a point's timing and again after a failed point.
- Unknown - requires confirmation: whether headless `claude -p` keeps the dedicated dir's
  sign-in refreshed for weeks unattended.

## Processes and stopping

The stage bridge (`dotnet ... GitFighter.Stage.dll`) and its Edge window are not game
processes: `Close-OldGames` leaves them alone, and `-StopStage` ends them.

Every game process records `runs/<prefix>/<role>.pid` (`referee`, `yoyo`, `zipview`, `zip`
for local; `referee`, `seat-left`, `seat-right` for cli). Referees end the game when any is
gone or says `left`. `Close-OldGames` (start of every game) stops only Git Fighter's own
scripts, at this repo's paths and those of an earlier copy.
