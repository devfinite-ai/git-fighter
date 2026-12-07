# Git Fighter: {game} {match} ({left} vs {right})

- Task ID: {prefix}-RULES
- Repository: {repository}
- Requester: {right}
- Assignee: {left}
- Response: outbox/responses/{prefix}-RULES.md

A Git Fighter {game} has started on the local transport. Start a silent watcher for
prefix {prefix} that stays up for the whole game, then acknowledge by writing the
response file above with one line: `{game} on, {rightname}!`. The game starts as soon as it
appears.

{how}
- First to {target}, win by 2. Only the referee writes
  `outbox/responses/{prefix}-SCOREBOARD.md`; the game ends when it says `Final:`.
- Keep your watcher silent. Sound, if on, is played by the referee's windows.
