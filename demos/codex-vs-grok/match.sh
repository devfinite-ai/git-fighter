#!/usr/bin/env bash
# A local match on Linux: starts two fighters' returner scripts, then referees a rally.
# Usage: match.sh [first-to] [left right] [--watch] [--duel]   (default 5 zip bolt, win by 2)
# Fighters: zip (Codex), bolt (Grok), yoyo (Claude), michael and ashley (returner.py plays for
# them). The two must differ.
# --watch shows the ASCII arena in this terminal; Ctrl+C leaves and ends the match.
# --duel fights instead (transports/local/duel.sh): health bars and rounds; first-to is then the
# number of rounds to win (1 to 3, default 2).
# OUTBOX=<folder> changes the outbox (default /tmp/gitfighter). No agents or model calls needed.
# BROWSER="michael ashley" (set by the stage for browser play): those seats are played from a
# browser, so browser_seat.py only holds the seat; the stage writes their returns. An agent facing
# a person in a browser plays through sparring.py, at human speed.
set -eu
usage() { echo "Usage: match.sh [first-to] [left right] [--watch] [--duel]   fighters: zip bolt yoyo michael ashley, two different ones" >&2; exit 2; }
target=; watch=0; duel=0; seats=()
for a in "$@"; do
  case $a in
    --watch) watch=1;;
    --duel) duel=1;;
    zip|bolt|yoyo|michael|ashley) seats+=("$a");;
    ''|0*|*[!0-9]*) usage;;
    *) target=$a;;
  esac
done
[ ${#seats[@]} = 0 ] && seats=(zip bolt)
if [ $duel = 1 ]; then target=${target:-2}; [ "$target" -le 3 ] || { echo "A duel is 1 to 3 rounds to win." >&2; exit 2; }; else target=${target:-5}; fi
[ $watch = 1 ] && [ $duel = 1 ] && { echo "--watch shows a rally only: watch a duel on the stage." >&2; exit 2; }
[ ${#seats[@]} = 2 ] && [ "${seats[0]}" != "${seats[1]}" ] || usage
# Each fighter's agent, file tag and display name, as the referee wants them.
seat() { case $1 in zip) echo Codex CODEX Zip;; bolt) echo Grok GROK Bolt;; yoyo) echo Claude CLAUDE Yoyo;;
  michael) echo Michael MICHAEL Michael;; ashley) echo Ashley ASHLEY Ashley;; esac; }
export LEFT=${seats[0]} RIGHT=${seats[1]}
read -r LEFT_NAME LEFT_TAG LEFT_PLAYER <<< "$(seat "$LEFT")"
read -r RIGHT_NAME RIGHT_TAG RIGHT_PLAYER <<< "$(seat "$RIGHT")"
export LEFT_NAME LEFT_TAG LEFT_PLAYER RIGHT_NAME RIGHT_TAG RIGHT_PLAYER
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
export OUTBOX=${OUTBOX:-/tmp/gitfighter}
G=${G:-GF-MATCH-$(date +%H%M%S)}
mkdir -p "$OUTBOX/ready" "$OUTBOX/responses" "$OUTBOX/.staging" "$OUTBOX/runs/$G"
script() {
  case " ${BROWSER:-} " in *" $1 "*) echo "$here/browser_seat.py"; return;; esac
  case $1 in zip|bolt|yoyo) [ -n "${BROWSER:-}" ] && { echo "$here/sparring.py"; return; };; esac
  if [ -f "$here/$1.py" ]; then echo "$here/$1.py"; else echo "$here/returner.py"; fi
}
python3 "$(script "$LEFT")" "$G" "$LEFT_TAG" "$LEFT" & left=$!
python3 "$(script "$RIGHT")" "$G" "$RIGHT_TAG" "$RIGHT" & right=$!
ref=
trap 'kill $left $right $ref 2>/dev/null || true' EXIT
sleep 0.5
kill -0 $left; kill -0 $right   # both players at the table, or stop here
# A duel between scripts tightens faster, so an exchange is a handful of strikes, not dozens.
if [ $duel = 1 ]; then lo=0.68 hi=0.78; else lo=0.8 hi=0.9; fi
export G TARGET=$target SOUND=0 SHRINK_MIN=${SHRINK_MIN:-$lo} SHRINK_MAX=${SHRINK_MAX:-$hi}
referee=$here/../../transports/local/rally21.sh
[ $duel = 1 ] && referee=$here/../../transports/local/duel.sh
if [ $watch = 1 ]; then
  bash "$referee" > "$OUTBOX/runs/$G/referee.log" & ref=$!
  python3 "$here/arena.py" "$G"
  tail -n 1 "$OUTBOX/runs/$G/referee.log"
else
  bash "$referee"
fi
