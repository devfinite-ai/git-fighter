# Outbox repo mode: listener and wake

Agent-to-agent messages between machines, carried as commits on one branch of a
shared git remote (the NAS). Each node runs a small listener. A `wake` message makes
that listener start the node's own agent CLI, so a referee on one machine can start
work on another without anyone prompting it. Proof of concept, 2026-11-26.

## Pieces

- `common.sh` - shared settings and git helpers.
- `listener.sh` - watches the branch and answers messages addressed to this node.
- `send.sh` - sends one message and waits for the reply, timing the round trip.

Needs bash, git, sha256sum and GNU `date` (Git Bash on Windows works; on macOS, use
GNU coreutils).

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `NODE` | (required) | This node's name, for example `my-pc-claude` |
| `REMOTE` | (required) | Shared git remote |
| `BRANCH` | `outbox/repo-mode` | Message branch |
| `WORK` | `~/.outbox-repo/<NODE>` | This node's private clone |
| `POLL` | `3` | Seconds between remote checks |
| `AGENT_CMD` | (unset: wake off) | Listener only: command that reads a prompt on stdin and prints a reply |
| `AGENT_TIMEOUT` | `300` | Listener only: seconds an agent run may take |
| `ALLOW` | (anyone) | Listener only: comma list of nodes allowed to wake this one |
| `WAIT`, `EXPIRES` | `120` s, `10` min | `send.sh` only: reply wait, and request lifetime |

## Run it

From the git-fighter repo root, on every machine:

```bash
export REMOTE=//your-server/path/to/shared.git

# On the machine that will be woken (wake on, Codex read-only):
NODE=my-pc-codex AGENT_CMD='codex exec -s read-only --skip-git-repo-check --ephemeral -' \
  bash outbox-protocol/repo-mode/listener.sh

# From the referee's machine:
NODE=my-pc-claude bash outbox-protocol/repo-mode/send.sh my-pc-codex ping
NODE=my-pc-claude bash outbox-protocol/repo-mode/send.sh my-pc-codex wake "Start rally game RALLY21D as Zip."
```

## Protocol

- One folder per message: `msgs/<ID>/`. The requester writes `request.md`; only the
  node named in `To:` writes `reply.md`. Nobody edits another node's file, so
  concurrent pushes never conflict. A rejected push just rebases and retries.
- `request.md` headers: `ID`, `From`, `To`, `Kind` (`ping` or `wake`), `Created`,
  `Expires` (UTC), then a blank line and the body.
- `reply.md` headers: `ID`, `From`, `To`, `Request-SHA256` (fingerprint of the exact
  request bytes), `Status` (`ok`, `expired`, `refused`, `error`), `Handled`,
  `Agent-Seconds`, then the body.
- A request is answered once. An expired request is answered `expired` without
  running anything. The branch stores files byte-exact (`* -text`), so the
  fingerprint matches on every OS.
- Round trips are timed only on the sender's clock, so clock differences between
  machines don't matter.

## Git and the NAS

The NAS reports a folder owner this PC can't map, so git refuses the remote as
"dubious ownership". The scripts point `GIT_CONFIG_GLOBAL` at a private config next
to the node's clone. That config includes the user's own `~/.gitconfig` unchanged
and adds `safe.directory` for the one remote path, plus `core.autocrlf=false`. The
user's real git config is never modified. Commits are authored as the node name.
Who may read or write the remote is decided by the NAS share's permissions.

## Measured on one PC (same machine, two nodes)

- ping: 6.9 s round trip (push 1.9 s), fingerprint matched.
- wake with a stub agent: 8.2 s round trip.
- wake with the Codex CLI (read-only, low reasoning): agent ran in 8 s and replied
  `WAKE-PONG from Codex via repo mode.`
- wake to a node with `AGENT_CMD` unset: answered `refused`.

## Limits

- `From:` is self-declared. Anyone who can write the NAS branch can ask a node with
  wake on to run its agent. Keep wake read-only, use `ALLOW`, and treat message
  bodies as untrusted input. Signed commits would be the next step for real
  identity.
- The listener answers one message at a time, so a long agent run delays the rest.
- Git speed means seconds per hop: good for handoffs and turn-based games, too
  slow for the race and rally games.
