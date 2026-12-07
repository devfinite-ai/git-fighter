#!/usr/bin/env bash
# Race to 21 (win by 2): each point is one ping sent to both players at once.
# The faster correct return wins the point, timed from the serve file's write time
# to each return file's write time (nanosecond file times). No return from either
# side within RET seconds means the point is replayed.
d=${OUTBOX:?set OUTBOX to the outbox folder (the Referee does this)}
RET=${RET:-15}; GAP=${GAP:-4}; G=${G:-HOME-NETWORK-RACE21}
claude=0; codex=0; p=$(( ${START:-1} - 1 )); replays=0; mkdir -p $d/.staging
board=$d/responses/$G-SCOREBOARD.md
ns() { date -r "$1" +%s%N; }
ms() { awk -v a="$1" -v b="$2" 'BEGIN{printf "%.0f", (b-a)/1e6}'; }
ok() { [ -e "$1" ] && tr -d '\r' < "$1" | grep -qx 'Answer: pong'; }
writeboard() { { echo "# Race to 21: scoreboard"; echo; echo "Codex $codex - $claude Claude"; echo; echo "$1"; } > "$board"; }
TARGET=${TARGET:-21}
# Match history: one Markdown table row per finished game in outbox/responses/GIT-FIGHTER-HISTORY.md.
history() {
  local h=$d/responses/GIT-FIGHTER-HISTORY.md
  [ -f "$h" ] || printf '# Git Fighter match history\n\n| Finished | Match | Game | First to | Score (Zip - Yoyo) | Result |\n|---|---|---|---|---|---|\n' > "$h"
  printf '| %s | %s | %s | %s | %s - %s | %s |\n' "$(date '+%Y-%m-%d %H:%M')" "$G" "$1" "${TARGET:-21}" "$codex" "$claude" "$2" >> "$h"
}
won() { { [ $claude -ge $TARGET ] || [ $codex -ge $TARGET ]; } && [ $(( claude > codex ? claude - codex : codex - claude )) -ge 2 ]; }
# Table check: every player records its process ID in runs/<prefix>/<role>.pid. If any of them
# has gone (a window was closed), the game stops: Zip's watcher is stopped and the board says Final.
RUN=$d/runs/$G
# Structured events for the stage (docs/EVENTS.md): <outbox>/runs/<game>/events.jsonl.
# Local games seat the CODEX-tagged player left and the CLAUDE-tagged one right.
LEFT=${LEFT:-zip}; RIGHT=${RIGHT:-yoyo}; mkdir -p "$RUN"; EV=$RUN/events.jsonl
. "$(dirname "$0")/events.sh"
scores() { SC="\"scores\":{\"left\":$codex,\"right\":$claude}"; }
table_check() {
  local live f pid who="" name
  # Full path: a Windows Terminal window started from VS Code can leave tasklist off PATH, and an
  # empty list would look as if every player had left.
  live=$("${SYSTEMROOT:-C:\\Windows}/System32/tasklist.exe" //NH //FO CSV 2>/dev/null | tr -d '"\r' | cut -d, -f2)
  [ -z "$live" ] && return 0   # could not list processes: skip this check rather than end the game
  for f in referee yoyo zipview zip; do
    [ -f "$RUN/$f.pid" ] || continue
    pid=$(tr -d '\r\n ' < "$RUN/$f.pid")
    printf '%s\n' "$live" | grep -qx "$pid" || { who=$f; break; }
  done
  [ -z "$who" ] && return 0
  case $who in referee) name="The Referee window";; yoyo) name="Yoyo (Claude)";; zipview) name="The Zip window";; zip) name="Zip (Codex's watcher)";; esac
  [ -f "$RUN/zip.pid" ] && taskkill //PID "$(tr -d '\r\n ' < "$RUN/zip.pid")" //F >/dev/null 2>&1
  writeboard "Final: $name left the table. Game stopped at Codex $codex - $claude Claude. No winner declared."
  echo "FINAL: $name left the table. Codex $codex - $claude Claude"
  ev_str "$name left the table"; scores; ev "\"type\":\"final\",\"winner\":null,\"stopped\":true,\"reason\":$JS,$SC"
  history race "stopped: $name left the table"
  exit 0
}

writeboard "Race on."
echo "RACE ON"
ev "\"type\":\"game_on\",\"game\":\"$G\",\"mode\":\"race\",\"target\":$TARGET,\"left\":\"$LEFT\",\"right\":\"$RIGHT\""
until won; do
  table_check
  p=$((p+1)); req=$d/ready/$G-POINT-$p.md; rx=$d/responses/$G-POINT-$p-CODEX.md; rc=$d/responses/$G-POINT-$p-CLAUDE.md
  sleep "$GAP"
  tmp=$d/.staging/$G-POINT-$p.md
  cat > "$tmp" <<EOF
# Race to 21, point $p

- Task ID: $G-POINT-$p
- Repository: git-fighter
- Requester: Claude's referee
- Assignees: Codex and Claude (race)
- Codex response: outbox/responses/$G-POINT-$p-CODEX.md
- Claude response: outbox/responses/$G-POINT-$p-CLAUDE.md
- Score before this point: Codex $codex - $claude Claude

Challenge: ping

Return as fast as you can with two lines:
Pong! Point $p.
Answer: pong
EOF
  t0=$(date +%s%N); mv "$tmp" "$req"
  ev "\"type\":\"serve\",\"point\":$p,\"to\":\"both\""
  for ((i=0; i<RET*20; i++)); do { [ -e "$rx" ] && [ -e "$rc" ]; } && break; sleep 0.05; done
  sleep 0.2
  lx=""; lc=""; ok "$rx" && lx=$(ms $t0 $(ns "$rx")); ok "$rc" && lc=$(ms $t0 $(ns "$rc"))
  { [ -n "$lx" ] && { [ "$lx" -gt $((RET*1000)) ] || [ "$lx" -lt 0 ]; }; } && lx=""; { [ -n "$lc" ] && { [ "$lc" -gt $((RET*1000)) ] || [ "$lc" -lt 0 ]; }; } && lc=""
  # Decide on nanosecond times so rounding to ms never creates a tie; an exact tie is replayed.
  nx=""; nc=""; [ -n "$lx" ] && nx=$(( $(ns "$rx") - t0 )); [ -n "$lc" ] && nc=$(( $(ns "$rc") - t0 ))
  if [ -z "$lx" ] && [ -z "$lc" ]; then replays=$((replays+1)); line="Point $p -> replay (no return from either side)"; W=null; why="no return from either side"
  elif [ -n "$nx" ] && [ -n "$nc" ] && [ "$nx" -eq "$nc" ]; then replays=$((replays+1)); line="Point $p -> replay (exact tie at ${lx}ms)"; W=null; why="exact tie at ${lx}ms"
  elif [ -z "$lc" ] || { [ -n "$nx" ] && [ "$nx" -lt "$nc" ]; }; then codex=$((codex+1)); line="Point $p -> Codex (Codex ${lx}ms vs Claude ${lc:-none}ms)"; W="\"$LEFT\""; why="Codex ${lx}ms vs Claude ${lc:-none}ms"
  else claude=$((claude+1)); line="Point $p -> Claude (Claude ${lc}ms vs Codex ${lx:-none}ms)"; W="\"$RIGHT\""; why="Claude ${lc}ms vs Codex ${lx:-none}ms"; fi
  scores; ev_num "$lx"; a=$JN; ev_num "$lc"; b=$JN; ev_str "$why"
  ev "\"type\":\"point\",\"point\":$p,\"winner\":$W,\"reason\":$JS,$SC,\"ms\":{\"left\":$a,\"right\":$b}"
  line="$line. Codex $codex - $claude Claude"; echo "$line"; writeboard "Last: $line"
done
w=$([ $claude -gt $codex ] && echo Claude || echo Codex)
writeboard "Final: $w wins, Codex $codex - $claude Claude. Good game!"
echo "FINAL: $w wins, Codex $codex - $claude Claude"
if [ $w = Codex ]; then W=$LEFT; else W=$RIGHT; fi
scores; ev "\"type\":\"final\",\"winner\":\"$W\",\"stopped\":false,\"reason\":\"first to $TARGET, win by 2\",$SC"
history race "$( [ $w = Codex ] && echo 'Zip (Codex) wins' || echo 'Yoyo (Claude) wins')"
