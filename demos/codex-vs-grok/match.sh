#!/usr/bin/env bash
# Zip (Codex) v Bolt (Grok) on Linux: starts both returner scripts, then referees a rally.
# Usage: match.sh [first-to]      (default 5, win by 2)
# OUTBOX=<folder> changes the outbox (default /tmp/gitfighter). No agents or model calls needed.
set -eu
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
export OUTBOX=${OUTBOX:-/tmp/gitfighter}
G=${G:-GF-MATCH-$(date +%H%M%S)}
mkdir -p "$OUTBOX/ready" "$OUTBOX/responses" "$OUTBOX/.staging" "$OUTBOX/runs"
python3 "$here/zip.py" "$G" & zip=$!
python3 "$here/bolt.py" "$G" & bolt=$!
trap 'kill $zip $bolt 2>/dev/null || true' EXIT
sleep 0.5
kill -0 $zip && kill -0 $bolt   # both players at the table, or stop here
G=$G TARGET=${1:-5} SOUND=0 SHRINK_MIN=0.8 SHRINK_MAX=0.9 \
  LEFT=zip RIGHT=bolt RIGHT_NAME=Grok RIGHT_TAG=GROK RIGHT_PLAYER=Bolt \
  bash "$here/../../transports/local/rally21.sh"
