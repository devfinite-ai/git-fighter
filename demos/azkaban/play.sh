#!/bin/bash
# play.sh <scene> [seconds]
f="$(dirname "$(readlink -f "$0")")/$1.py"; clear
[ -s "$f" ] && python3 "$f" --seconds "${2:-120}" || echo "$1: no scene saved yet"
