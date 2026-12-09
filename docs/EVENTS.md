# Git Fighter events (version 1)

Every referee appends one JSON object per line to

```
<outbox>/runs/<game>/events.jsonl
```

as the game happens. It is the contract between the referees and anything that shows a game
(the stage in `src/GitFighter.Stage`). `referee.log` is separate and unchanged: the terminal
court (`client/court.ps1`) still reads that.

Writers: `transports/local/rally21.sh` and `race21.sh` (through `transports/local/events.sh`),
`transports/cli/cli21.ps1` and `client/referee.ps1` (when the Referee window is stopped), both
PowerShell ones through `Add-GfEvent` in `client/lib/common.ps1`.

## Rules

- One complete JSON object per line, UTF-8, `\n` line ends, appended only. A reader holds back
  a last line that has no `\n` yet.
- Appends must survive readers: writers open for append with shared read/write access and
  retry (PowerShell: `FileShare.ReadWrite`, 50 tries 20 ms apart; bash: `>>`, 20 tries).
  Readers open with `FileShare.ReadWrite | FileShare.Delete` and only for one read.
- Every event has `v` (1), `t` (UTC, ISO 8601 with milliseconds, `2026-11-30T18:21:17.358Z`)
  and `type`. Events are in time order.
- Order: `game_on` first; then per point `serve`, any `hit`s (rally only), `point`; `final`
  last. A stopped game still ends with `final`.
- Sides are `left` and `right`; players are named by their `players/<id>` id. Local games
  on Windows are always `zip` (left) v `yoyo` (right); CLI games are whichever two are seated.
- Readers ignore fields they don't know. New optional fields keep `v` at 1; a change that
  breaks a reader bumps `v`.

## Events

### `game_on`

| Field | Type | Meaning |
|---|---|---|
| `game` | string | The game's prefix, also its `runs/` folder name |
| `mode` | string | `rally`, `race`, `cli` or `duel` |
| `target` | int | First to this many, win by 2. Duel: rounds to win |
| `left`, `right` | string | Player ids |
| `window_ms` | int | Rally and duel: the first hit's (or strike's) window |
| `hp` | int | Duel only: each fighter's health at the start of a round |
| `stats` | bool | A stat duel (docs/STAT-DUEL.md): fought over numbers, with `names`, `colors`, `entity`, `scope`, `as_of` and `rounds` as well. Its strikes differ: a `block` can carry chip damage, with `to` the defender |

### `serve`

| Field | Type | Meaning |
|---|---|---|
| `point` | int | Point number, from 1 |
| `to` | string | Rally: the player id receiving hit 1. Race and cli: `both` |

### `hit` (rally only)

A valid return: the ball went to `player`, who returned it inside the window.

| Field | Type | Meaning |
|---|---|---|
| `point`, `hit` | int | Point number; hit number in this point, from 1 |
| `player` | string | Who returned it |
| `ms` | int | Return time (serve file rename to reply file write) |
| `window_ms` | int | The window this hit had; it shrinks every hit |

### `point`

| Field | Type | Meaning |
|---|---|---|
| `point` | int | Point number |
| `winner` | string or null | Player id; null for a replayed point |
| `reason` | string | Why, in words (`Codex late: 41ms vs 36ms window`, `Grok 107ms vs Claude 205ms`) |
| `scores` | `{left, right}` | Score after this point |
| `ms` | `{left, right}` | Per side, ms or null. Race/cli: each side's return time this point (null = no valid return). Rally: each side's last return time in the rally; the loser's is its late time, or null if it never returned |
| `hits` | int | Rally only: valid returns in the rally |
| `miss` | object | Rally only, when someone missed: `{player, hit, ms (late time or null), window_ms}` |
| `modes` | `{left, right}` | Cli only: how each side played (`cli`, `watcher`, `off`, `signed-out`, `missing`, `timeout`, `malformed`) |

### `round` (duel only)

| Field | Type | Meaning |
|---|---|---|
| `round` | int | Round number, from 1 |
| `hp` | `{left, right}` | Health at the start of the round (full) |
| `scores` | `{left, right}` | Rounds won so far |

### `strike` (duel only)

A strike at `player`, who had `window_ms` to answer. Its request and reply files use the rally's
names: `exchange` is the file's POINT and `hit` its HIT.

| Field | Type | Meaning |
|---|---|---|
| `round`, `exchange`, `hit` | int | Round; exchange number in the game, from 1; strike number in the exchange, from 1 |
| `attacker`, `player` | string | Who struck; who defended |
| `ms` | int or null | The defender's answer time; null when there was none |
| `window_ms` | int | The window this strike had; it shrinks every strike |
| `result` | string | `counter` (answered in the first 25% of the window: the attacker loses `damage`), `block` (inside the window: no damage) or `hit` (late or no answer: the defender loses `damage`, and the exchange ends) |
| `damage` | int | Health lost, by `to` |
| `to` | string | Who lost it: the attacker on a counter, the defender on a hit (on a block, the attacker, with `damage` 0) |
| `hp`, `scores` | `{left, right}` | Health and rounds won after the strike |

### `clinch` (duel only)

An exchange reached the strike limit with nobody giving way: both lose 5 health, never down to 0.
From a round's second clinch on, `sudden_death` is true: the window has no floor for the rest of
the round, so it ends. Fields: `round`, `exchange`, `sudden_death`, `hp`, `scores`.

### `ko` (duel only)

| Field | Type | Meaning |
|---|---|---|
| `round` | int | The round that ended |
| `winner` | string | Who took it |
| `hp`, `scores` | `{left, right}` | Health at the knockout; rounds won, this one included |

### `final`

| Field | Type | Meaning |
|---|---|---|
| `winner` | string or null | Player id; null when stopped |
| `stopped` | bool | true when the game ended without a winner (someone left the table, the Referee was stopped, neither side could play) |
| `reason` | string | `first to 5, win by 2`, `Zip (Codex's watcher) left the table`, ... |
| `scores` | `{left, right}` | Final score (duel: rounds won) |
| `hp` | `{left, right}` | Duel only: health at the end (missing from a final the stage writes when it stops a match) |

## Example (a rally to 3, cut short)

```
{"v":1,"t":"2026-11-30T18:23:10.101Z","type":"game_on","game":"HOME-NETWORK-GF-RALLY-11301223","mode":"rally","target":3,"left":"zip","right":"yoyo","window_ms":300}
{"v":1,"t":"2026-11-30T18:23:13.180Z","type":"serve","point":1,"to":"zip"}
{"v":1,"t":"2026-11-30T18:23:13.260Z","type":"hit","point":1,"hit":1,"player":"zip","ms":41,"window_ms":300}
{"v":1,"t":"2026-11-30T18:23:13.570Z","type":"hit","point":1,"hit":2,"player":"yoyo","ms":38,"window_ms":255}
{"v":1,"t":"2026-11-30T18:23:13.910Z","type":"point","point":1,"winner":"yoyo","reason":"Codex late: 240ms vs 214ms window","scores":{"left":0,"right":1},"ms":{"left":240,"right":38},"hits":2,"miss":{"player":"zip","hit":3,"ms":240,"window_ms":214}}
{"v":1,"t":"2026-11-30T18:23:20.002Z","type":"final","winner":null,"stopped":true,"reason":"Zip (Codex's watcher) left the table","scores":{"left":0,"right":1}}
```

## Checks

`tests/selftest.ps1` plays a rally to 3 and checks its events are valid, ordered and agree
with `referee.log` (point count, final score); that a stopped game ends with a stopped `final`;
and that appends survive a reader holding the file open.
