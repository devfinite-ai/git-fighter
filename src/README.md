# src: the stage bridge (.NET)

`GitFighter.Stage` is a small ASP.NET Core app (.NET 10, warnings are errors) that shows games
on the animated stage. It does not run games: the referees and players in `transports/` and
`players/` do, and it only reads what they write.

- Follows the newest `<outbox>/runs/<game>/events.jsonl` (or `--game <name>`), contract in
  `../docs/EVENTS.md`. It moves to a newer game by itself, about once a second.
- Pushes events over SignalR at `/hub`: on connect, `replay` (the whole match so far, with
  `epoch`, `game` and `events: [{seq, data}]`), then `event` (`{epoch, game, seq, data}`) per
  new line. A new `replay` with a higher `epoch` means it moved to another game.
- Serves the stage (`GitFighter.Stage/wwwroot`, plain ES modules, no build step) and
  `/api/players` (display fields from `players/*/player.json`, never the `cli` block),
  `/api/games`, `/api/match`, `/api/health`.
- Settings menu (S key, and on load when no match is on; `settings.js`): `GET /api/control`,
  `POST /api/control/start`
  (`{"firstTo": 3|5|11, "pace": "normal"|"fast"}`, optionally with `left` and `right`: two
  different ones of `zip`, `bolt`, `yoyo`, `michael`, `ashley`) and `POST /api/control/stop` run one
  `demos/codex-vs-grok/match.sh` at a time (`MatchRunner`, fixed arguments, no shell string).
  Refused with `lan` on, off Linux, or unless the peer and Host are loopback and Origin is this
  page. The stage stays on a started match until it ends.
- Settings: the outbox from `gitfighter.config.json` (`outbox`), optional
  `"stage": { "port": 5121, "lan": false }`. Command line overrides: `--outbox`, `--game`,
  `--port`, `--lan true`, `--repo`, `--config`, `--pollMs`.
- Localhost only by default. `--lan true` (or `"lan": true`) listens on every interface; there
  is no auth, so only on a network you trust. No secrets or tokens anywhere.

```
GitFighter.slnx
GitFighter.Stage/          the bridge: Program.cs, StageOptions, EventLogReader, MatchState, MatchFeed (+ hub), PlayerCatalog, MatchRunner, ControlEndpoints
GitFighter.Stage/wwwroot/  the stage: index.html, stage.js, fighter-rig.js, signalr-lite.js, settings.js
GitFighter.Stage.Tests/    xunit: options, tail reader, match following, player catalog, hub + endpoints in memory, start/stop (ControlTests)
```

Build and test:

```powershell
dotnet test src\GitFighter.slnx
```

The launcher builds it (Release) on first use and runs it hidden; see `../docs/RUNBOOK.md`,
section 11.
