#!/usr/bin/env bash
# Zip (Codex) v Bolt (Grok) on Linux: starts both returner scripts, then referees a rally.
# Usage: match.sh [first-to] [--watch]      (default 5, win by 2)
# --watch shows the ASCII arena in this terminal; Ctrl+C leaves and ends the match.
# OUTBOX=<folder> changes the outbox (default /tmp/gitfighter). No agents or model calls needed.
set -eu
target=5; watch=0
for a in "$@"; do [ "$a" = --watch ] && watch=1 || target=$a; done
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
export OUTBOX=${OUTBOX:-/tmp/gitfighter}
G=${G:-GF-MATCH-$(date +%H%M%S)}
mkdir -p "$OUTBOX/ready" "$OUTBOX/responses" "$OUTBOX/.staging" "$OUTBOX/runs/$G"
python3 "$here/zip.py" "$G" & zip=$!
python3 "$here/bolt.py" "$G" & bolt=$!
ref=
trap 'kill $zip $bolt $ref 2>/dev/null || true' EXIT
sleep 0.5
kill -0 $zip && kill -0 $bolt   # both players at the table, or stop here
export G TARGET=$target SOUND=0 SHRINK_MIN=0.8 SHRINK_MAX=0.9
export LEFT=zip RIGHT=bolt RIGHT_NAME=Grok RIGHT_TAG=GROK RIGHT_PLAYER=Bolt
if [ $watch = 1 ]; then
  bash "$here/../../transports/local/rally21.sh" > "$OUTBOX/runs/$G/referee.log" & ref=$!
  python3 "$here/arena.py" "$G"
  tail -n 1 "$OUTBOX/runs/$G/referee.log"
else
  bash "$here/../../transports/local/rally21.sh"
fi
