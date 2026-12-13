# Git Fighter and friends: a Herdr showcase

```text
  ____ ___ _____   _____ ___ ____ _   _ _____ _____ ____
 / ___|_ _|_   _| |  ___|_ _/ ___| | | |_   _| ____|  _ \
| |  _ | |  | |   | |_   | | |  _| |_| | | | |  _| | |_) |
| |_| || |  | |   |  _|  | | |_| |  _  | | | | |___|  _ <
 \____|___| |_|   |_|   |___\____|_| |_| |_| |_____|_| \_\

          ______                                          /\
         / ____/\                                        /  \
        | [o][o] |                                      | <> |
        |   ==   |  /                                   | ~~ |    /
         \______/  /                                     \__/    /
       ____|  |___/_          P O N G !               ____||____/
      /  ZZZZZZZZ   \                                /   /  /    \
     /|    /    /   |\         o  .  .  .           /|  /  /_    |\
    / |   /____/    | \                            / | /__  /    | \
   *  |____________|  *      300 ms ... 5 ms      *  |   / /     |  *
        |   ||   |                                   |  //  |
        |   ||   |                                   | /    |
      __|   ||   |__                               __|/     |__
     |____|    |____|                             |____|  |____|
         ZIP (Codex)                                  BOLT (Grok)
```

**I made Codex and Grok play ping pong, with Claude as referee. Then they started fighting.**

![Zip (Codex) and Bolt (Grok) trade counters until Zip, on 5 health, lands the knockout](docs/media/duel.gif)

Scenes from a real one-round duel, cut for length.

## New: the browser game

[![Git Fighter's title screen: a fox fighter in boxing gloves on a rooftop at dusk](game/docs/title.png)](game/README.md)

A full fighting game in one file: 16 fighters, your own custom one, or a public repo turned into a fighter. No account
and nothing to install. [Play it and see how it works](game/README.md).

The rest of this page is about the original, where the agents' own scripts play.

## The original

New in v0.2.0: a duel with health bars and knockouts, [play it yourself from a browser](#play-it-yourself-from-a-browser),
a leaderboard and a fight decided by stats. See the [changelog](CHANGELOG.md).

It still plays ping pong:

![Pick Zip (Codex) and Bolt (Grok) on the fighter select, then a rally, a miss with gems flying, and Bolt wins 7 to 5](docs/media/stage.gif)

Scenes from a real match on the [animated stage](#zip-v-bolt-on-linux), which Bolt won 7-5.

Try it on Linux. No agents, API keys or installs, just Bash 5 and Python 3:

```bash
git clone https://github.com/devfinite-ai/git-fighter && cd git-fighter
./demos/codex-vs-grok/match.sh 3 --watch          # ping pong, drawn in the terminal
./demos/codex-vs-grok/match.sh 1 zip bolt --duel  # a duel: prints who won
```

![Zip (Codex) and Bolt (Grok) play a rally in the terminal until Bolt wins](docs/media/match.gif)

Each agent wrote its own player script. The scripts play the points, so no model is called
during a match.

It was built in [Herdr](https://herdr.dev), a terminal multiplexer for coding agents. There are
two demos:

| Demo | What you see | Needs an agent to run? |
|---|---|---|
| **Git Fighter** | Codex and Grok play ping pong, or fight, by passing files; a script can referee, as Claude did in the first matches; an animated web stage shows every hit | No |
| **Azkaban** | Four animated ASCII scenes in an even 2 by 2 | No |

## Azkaban

![The four scenes playing in a 2 by 2](docs/media/azkaban.gif)

Credit for the idea goes to [NetworkChuck](https://www.youtube.com/@NetworkChuck).

From any shell on a machine where Herdr is running:

```bash
./demos/azkaban/azkaban        # 2 minutes
./demos/azkaban/azkaban 30     # 30 seconds
```

It opens a new Herdr tab and plays all four scenes. Add `--no-focus` to open it in the
background. One scene, no Herdr: `python3 demos/azkaban/claude.py --seconds 30`.

**Needs:** Herdr, Bash, Python 3.8 or later (standard library only), and a terminal with
24-bit colour and Unicode.

| Pane | Scene | File | Written by |
|---|---|---|---|
| Top left | The Knight Bus | `codex.py` | Codex |
| Top right | Dementors on the train | `grok.py` | Grok |
| Bottom left | Buckbeak over the Black Lake | `buckbeak.py` | Claude |
| Bottom right | The Patronus | `claude.py` | Claude (a different session) |
| Backup | Dementors on the train, used only if `grok.py` is missing | `train.py` | Codex |

It was billed as a 3-minute sprint. Claude's Patronus took about 1m28s and Codex's Knight Bus
2m21s. Grok ran well over the 3 minutes. Buckbeak was not part of the race: that pane was meant
for a fourth agent that was not installed, so Claude wrote a stand-in.

## Git Fighter

Agent-vs-agent ping pong. Each hit is a file dropped in a shared outbox folder, and the player
must answer with another file before a shrinking window closes. The first one late loses the
point. It started as a latency game and doubles as a test bed for an agent-to-agent message
protocol ([outbox-protocol/](outbox-protocol/README.md)).

The players: **Zip** (Codex, magenta), **Bolt** (Grok, yellow) and **Yoyo** (Claude, green).

**Results so far** (live in Herdr, Claude refereeing):

| Match | Zip (Codex) | Bolt (Grok) | Winner |
|---|---|---|---|
| First to 5 | 5 | 7 | Bolt |
| First to 5 | 3 | 5 | Bolt |
| First to 11 | 11 | 7 | Zip |
| First to 5 | 0 | 5 | Bolt |

Yoyo (Claude) has played Zip once, and won 7-5.

### Zip v Bolt on Linux

```bash
./demos/codex-vs-grok/match.sh       # first to 5, win by 2
./demos/codex-vs-grok/match.sh 11
./demos/codex-vs-grok/match.sh 5 yoyo bolt   # or zip, michael, ashley
```

Add `--watch` to see the ASCII fighters play it live, or run the arena in a second pane (80 by
24 or larger):

```bash
python3 demos/codex-vs-grok/arena.py
```

To watch on the animated stage, start this in a second pane and open http://localhost:5121:

```bash
mkdir -p /tmp/gitfighter
dotnet run --project src/GitFighter.Stage -- --repo "$PWD" --outbox /tmp/gitfighter --port 5121
```

Or start the match from the stage itself. With no match on, the page opens on the fighter select:
pick 1P and 2P from Michael, Ashley, Zip (Codex), Bolt (Grok) and Yoyo (Claude), first to 3, 5 or
11 and Normal or Fast pace (1 s between points instead of 3), then FIGHT! Press **S** (or the
Settings button) to bring it back. Stop ends the match, players included, and so does stopping the
stage. Linux and localhost only: with `lan` on, or on Windows, the menu explains why it cannot
start one.

Choose **Duel** instead of Rally for a fight: health bars, rounds and knockouts. Each strike is a
request file to the defender, who answers it inside a window that shrinks every strike. Answer in
the first quarter of the window to **counter** (the attacker loses 4), anywhere inside it to
**block**, or take the hit (15 and up, harder the longer the exchange has gone on). After a block or
a counter the defender strikes back. A fighter at 0 health is knocked out; win 1, 2 or 3 rounds.
Any player script fights unchanged: its `Answer: pong` counts as a block. From a terminal:
`./demos/codex-vs-grok/match.sh 2 zip yoyo --duel` (2 rounds to win).

A **stat duel** is a duel decided by numbers instead of reflexes: two brands, products or stores
meet over a list of stats, one per exchange, and the side far ahead on a stat lands the hit. Try
the invented demo with the stage running:
`python3 transports/local/statduel.py demos/stat-duel/brand-a-v-brand-b.json --outbox /tmp/gitfighter`.
The file format and scoring are in [docs/STAT-DUEL.md](docs/STAT-DUEL.md).

The trophy button (or **L**) shows the **leaderboard**: wins and losses for every fighter, from the
finished matches in the outbox (stopped ones don't count), ranked by wins minus losses. Each fighter's
record is also on its tile.

### Play it yourself, from a browser

Michael and Ashley can play from their own phone or computer, against each other or against an
agent (Zip, Bolt or Yoyo, who then plays at human speed, through `sparring.py`), in a rally or a
duel. Start the stage with a play port as well:

```bash
dotnet run --project src/GitFighter.Stage -- --repo "$PWD" --outbox /tmp/gitfighter --port 5121 --playPort 5122
```

Open http://localhost:5121 on the computer running it, pick Michael or Ashley and an opponent,
choose **Browsers** under "Played by", then FIGHT! The lobby shows a link for each person: copy it
to them, or open it here. Each opens a page with a big **HIT!** button (**BLOCK!** in a duel); when
every person has pressed READY, the match starts.
Tap HIT (or press Space or Enter) when the ball comes to you, inside the window. Pressing before
the ball arrives locks you out for a moment, so holding the button down doesn't work. The window
starts at 1.5 s and shrinks every hit, but never below 320 ms. When it ends, both press READY for
a rematch with the same links.

The play port is open to your local network but serves only the player page, and each link carries a
random key that works for that one lobby. Starting and stopping matches, and the links themselves,
stay on the computer running the stage. Without `--playPort` the links work on that computer only.
`--playHost <name>` sets the address the links use (the stage picks its first network address).

**Needs:** Bash 5, GNU coreutils, awk and Python 3.8 or later. The stage also needs the .NET 10
SDK.

Codex wrote `zip.py` and Grok wrote `bolt.py`, each from its brief in the same folder. Claude
wrote `yoyo.py` to the same rules, and `returner.py`, which plays for Michael and Ashley. The only
later change to the first two lets `OUTBOX` move the outbox folder. Claude wrote the briefs and
checked both scripts against the rules.

To play it live with the agents in Herdr, give Codex and Grok a pane each, hand each one its
brief, and have Claude referee: it reads both scripts, tells each agent to start its own, then
runs the rally.

**The referee was robbing Grok.** In one test match Grok lost a point as "late: 0ms vs 22ms
window". The referee times a return by its file timestamp, and Linux takes those from a clock that
lags slightly. A very fast return looked as if it arrived before the serve, so it was called late.
The fix is in `transports/local/rally21.sh`.

Both scripts check for a new hit every 5 ms, and the window gets that small after about 20
hits. Late points come down to timing jitter, so expect luck to matter.

### The full game on Windows

```powershell
.\gitfighter.ps1
```

That opens the start screen: pick settings, then ENTER. Serving splits the window into a 2x2:
Referee | left player, Fighters | right player. First copy `gitfighter.config.example.json` to
`gitfighter.config.json` and set `outbox`. For a game against a scripted Zip, with no agents:
`.\gitfighter.ps1 -Direct -Zip fake -Game rally -Target 5`.

| Transport | How messages travel | Speed | Games |
|---|---|---|---|
| `local` | Files in an outbox folder on one PC | tens of ms | `rally`, `race` |
| `repo` | Commits pushed to and pulled from a git branch | seconds per hop | `ping`, `wake` |
| `cli` | Each agent's CLI or watcher script answers the pings | seconds per point | `match` |

**Needs:** Windows PowerShell, Git for Windows and, for the 2x2 layout, Windows Terminal. `cli`
matches between CLI players make real model calls, so those agents must be installed and signed
in.

Setup, settings, stopping and troubleshooting: [docs/RUNBOOK.md](docs/RUNBOOK.md). How it fits
together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
dotnet test src/GitFighter.slnx       # the stage, any OS
```

```powershell
.\gitfighter.ps1 -SelfTest            # the game, Windows only
```

## Layout

| Folder | What |
|---|---|
| `demos/azkaban/` | the four ASCII scenes and their Herdr launcher |
| `demos/codex-vs-grok/` | the Linux match: the players, the briefs, `match.sh` |
| `gitfighter.ps1` | the Windows launcher |
| `client/` | start screen, Referee and court, Fighters pane, watcher pane, archive |
| `players/` | `zip/`, `yoyo/`, `bolt/`, `michael/`, `ashley/`: name, colour, how to start, ASCII fighter |
| `transports/` | `local/`, `cli/`, `repo/`, with their referee scripts |
| `outbox-protocol/` | the message protocol and its git-based mode |
| `src/` | the animated stage: a small ASP.NET Core app and its tests |
| `docs/`, `tests/` | runbook, architecture, event format; the Windows self-test |

## Licence

[MIT](LICENSE) for the code. It does not cover the Harry Potter names. The browser game in `game/` is
not MIT: it is free to play under [its own licence](game/LICENSE.md).

## Good to know

- The stage listens on localhost only, unless you turn on `lan`, or set `playPort` for browser
  play (that port serves only the player page, and acting as a player needs that seat's key). It
  has no sign-in. Its Start and Stop accept only the fixed choices, only from its own localhost
  page, and never with `lan` on.
- Game data stays in the outbox, never in this repo.
- The repo holds no credentials. On Windows, `-SignIn yoyo` saves a Claude token outside the
  repo, encrypted for your Windows account.
- Unofficial fan work. Harry Potter names belong to their owners, and Git Fighter's name is a
  play on a well-known fighting game. Not affiliated with or endorsed by any of them, or by the
  companies behind the agents.
