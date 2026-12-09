#!/usr/bin/env bash
# Rally to 21 (win by 2). Each point is a rally: the referee sends hit 1 to the receiver,
# then each valid return becomes the next hit to the other player. A return must land
# inside a window that starts at WIN0 ms and shrinks by SHRINK each hit; the first player
# who is late (or does not return) loses the point. The first receiver alternates each point.
# WIN_MIN (ms, default none) is a floor the window never shrinks below: for people playing.
d=${OUTBOX:?set OUTBOX to the outbox folder (the Referee does this)}
G=${G:-HOME-NETWORK-RALLY21}; WIN0=${WIN0:-300}; SHRINK=${SHRINK:-0.85}; PAUSE=${PAUSE:-0.25}
GAP=${GAP:-3}; MAXHITS=${MAXHITS:-60}; SOUND=${SOUND:-1}
# The two seats: display name, file tag and player name. The defaults are Zip (Codex) on the left
# and Yoyo (Claude) on the right; demos/codex-vs-grok/match.sh seats other pairs. Tags must differ.
LNAME=${LEFT_NAME:-Codex}; LTAG=${LEFT_TAG:-CODEX}; LPLAYER=${LEFT_PLAYER:-Zip}
RNAME=${RIGHT_NAME:-Claude}; RTAG=${RIGHT_TAG:-CLAUDE}; RPLAYER=${RIGHT_PLAYER:-Yoyo}
lpts=0; rpts=0; p=0; mkdir -p "$d/.staging"
board=$d/responses/$G-SCOREBOARD.md
ns() { date -r "$1" +%s%N; }
ok() { [ -e "$1" ] && tr -d '\r' < "$1" | grep -qx 'Answer: pong'; }
writeboard() { { echo "# Rally to 21: scoreboard"; echo; echo "$LNAME $lpts - $rpts $RNAME"; echo; echo "$1"; } > "$board"; }
TARGET=${TARGET:-21}
# Match history: one Markdown table row per finished game in outbox/responses/GIT-FIGHTER-HISTORY.md.
history() {
  local h=$d/responses/GIT-FIGHTER-HISTORY.md score="$lpts - $rpts"
  [ -f "$h" ] || printf '# Git Fighter match history\n\n| Finished | Match | Game | First to | Score (%s - %s) | Result |\n|---|---|---|---|---|---|\n' "$LPLAYER" "$RPLAYER" > "$h"
  # One file can hold several pairs: a pair the heading does not name is named in its row.
  [[ $(<"$h") == *"Score ($LPLAYER - $RPLAYER)"* ]] || score="$LPLAYER $lpts - $rpts $RPLAYER"
  printf '| %s | %s | %s | %s | %s | %s |\n' "$(date '+%Y-%m-%d %H:%M')" "$G" "$1" "${TARGET:-21}" "$score" "$2" >> "$h"
}
won() { { [ $rpts -ge $TARGET ] || [ $lpts -ge $TARGET ]; } && [ $(( rpts > lpts ? rpts - lpts : lpts - rpts )) -ge 2 ]; }
# Table check: every player records its process ID in runs/<prefix>/<role>.pid. If any of them
# has gone (a window was closed), the game stops: Zip's watcher is stopped and the board says Final.
RUN=$d/runs/$G
# Structured events for the stage (docs/EVENTS.md): <outbox>/runs/<game>/events.jsonl.
# The $LTAG-tagged player (CODEX by default) sits left, the $RTAG-tagged one (CLAUDE) right.
LEFT=${LEFT:-zip}; RIGHT=${RIGHT:-yoyo}; mkdir -p "$RUN"; EV=$RUN/events.jsonl
. "$(dirname "$0")/events.sh"
tid_of() { if [ "$1" = "$LTAG" ]; then TID=$LEFT; else TID=$RIGHT; fi; }
scores() { SC="\"scores\":{\"left\":$lpts,\"right\":$rpts}"; }
table_check() {
  local live f pid who="" name
  # Full path: a Windows Terminal window started from VS Code can leave tasklist off PATH, and an
  # empty list would look as if every player had left.
  live=$("${SYSTEMROOT:-C:\\Windows}/System32/tasklist.exe" //NH //FO CSV 2>/dev/null | tr -d '"\r' | cut -d, -f2)
  [ -z "$live" ] && return 0   # could not list processes: skip this check rather than end the game
  for f in referee "$RIGHT" zipview zip; do
    [ -f "$RUN/$f.pid" ] || continue
    pid=$(tr -d '\r\n ' < "$RUN/$f.pid")
    printf '%s\n' "$live" | grep -qx "$pid" || { who=$f; break; }
  done
  [ -z "$who" ] && return 0
  case $who in referee) name="The Referee window";; "$RIGHT") name="$RPLAYER ($RNAME)";; zipview) name="The Zip window";; zip) name="Zip (Codex's watcher)";; esac
  [ -f "$RUN/zip.pid" ] && taskkill //PID "$(tr -d '\r\n ' < "$RUN/zip.pid")" //F >/dev/null 2>&1
  writeboard "Final: $name left the table. Game stopped at $LNAME $lpts - $rpts $RNAME. No winner declared."
  echo "FINAL: $name left the table. $LNAME $lpts - $rpts $RNAME"
  ev_str "$name left the table"; scores; ev "\"type\":\"final\",\"winner\":null,\"stopped\":true,\"reason\":$JS,$SC"
  history rally "stopped: $name left the table"
  exit 0
}

# One long-lived beeper: each line written to it is a frequency to beep at.
if [ "$SOUND" = 1 ]; then
  exec 3> >(powershell.exe -NoProfile -Command '$i=[Console]::In; while(($l=$i.ReadLine()) -ne $null){ [console]::Beep([int]$l,40) }' >/dev/null 2>&1)
  beep() { echo "$1" >&3; }
else beep() { :; }; fi

writeboard "Rally on."
echo "RALLY ON"
ev "\"type\":\"game_on\",\"game\":\"$G\",\"mode\":\"rally\",\"target\":$TARGET,\"left\":\"$LEFT\",\"right\":\"$RIGHT\",\"window_ms\":$WIN0"
until won; do
  table_check
  p=$((p+1)); sleep "$GAP"
  (( p % 2 )) && to=$LTAG || to=$RTAG
  win=$WIN0; h=0; hits=""; lastL=""; lastR=""
  tid_of $to; ev "\"type\":\"serve\",\"point\":$p,\"to\":\"$TID\""
  while :; do
    h=$((h+1)); wms=$(awk -v w="$win" 'BEGIN{printf "%d", w}')
    name=$G-POINT-$p-HIT-$h-TO-$to.md; tmp=$d/.staging/$name; req=$d/ready/$name
    r=$d/responses/$G-POINT-$p-HIT-$h-$to.md
    cat > "$tmp" <<EOF
# Rally to 21, point $p, hit $h, to $to

- Task ID: $G-POINT-$p-HIT-$h
- Assignee: $to
- Response: outbox/responses/$G-POINT-$p-HIT-$h-$to.md
- Window: $wms ms
- Score: $LNAME $lpts - $rpts $RNAME

Challenge: ping
Return with two lines:
Pong! Point $p hit $h.
Answer: pong
EOF
    t0=$(date +%s%N); mv "$tmp" "$req"
    limit=$(( wms * 1000000 )); miss=""
    while :; do
      [ -e "$r" ] && break
      [ $(( $(date +%s%N) - t0 )) -gt $(( limit + 1000000000 )) ] && break   # give up 1 s past the window
      sleep 0.005
    done
    if ok "$r" || { sleep 0.05; ok "$r"; }; then
      lat=$(( $(ns "$r") - t0 ))
      # Linux stamps files with a clock that lags by up to one kernel tick (10 ms at most), so a
      # very fast return can look as if it came just before the serve. Count that as 0 ms.
      [ $lat -lt 0 ] && [ $lat -gt -10000000 ] && lat=0
      lms=$(( lat / 1000000 ))
      if [ $lat -le $limit ] && [ $lat -ge 0 ]; then
        hits="$hits ${to:0:2}${lms}"; [ $to = "$LTAG" ] && beep 780 || beep 330
        [ $to = "$LTAG" ] && lastL=$lms || lastR=$lms
        tid_of $to; ev "\"type\":\"hit\",\"point\":$p,\"hit\":$h,\"player\":\"$TID\",\"ms\":$lms,\"window_ms\":$wms"
      else miss="late: ${lms}ms vs ${wms}ms window"; missms=$lms; fi
    else miss="no return inside ${wms}ms"; missms=""; fi
    if [ -n "$miss" ]; then
      if [ $to = "$LTAG" ]; then rpts=$((rpts+1)); winner=$RNAME; loser=$LNAME; else lpts=$((lpts+1)); winner=$LNAME; loser=$RNAME; fi
      [ $winner = "$LNAME" ] && beep 1200 || beep 220
      line="Point $p -> $winner after $((h-1))-hit rally ($loser $miss). Hits:${hits:- none}. $LNAME $lpts - $rpts $RNAME"
      if [ $to = "$LTAG" ]; then lastL=$missms; else lastR=$missms; fi
      ev_str "$loser $miss"; R=$JS; scores; ev_num "$lastL"; a=$JN; ev_num "$lastR"; b=$JN; ev_num "$missms"
      tid_of $to; M=$TID; if [ $winner = "$LNAME" ]; then W=$LEFT; else W=$RIGHT; fi
      ev "\"type\":\"point\",\"point\":$p,\"winner\":\"$W\",\"reason\":$R,$SC,\"ms\":{\"left\":$a,\"right\":$b},\"hits\":$((h-1)),\"miss\":{\"player\":\"$M\",\"hit\":$h,\"ms\":$JN,\"window_ms\":$wms}"
      break
    fi
    if [ $h -ge $MAXHITS ]; then
      line="Point $p -> replay ($MAXHITS-hit rally limit). $LNAME $lpts - $rpts $RNAME"
      scores; ev_num "$lastL"; a=$JN; ev_num "$lastR"; b=$JN
      ev "\"type\":\"point\",\"point\":$p,\"winner\":null,\"reason\":\"$MAXHITS-hit rally limit\",$SC,\"ms\":{\"left\":$a,\"right\":$b},\"hits\":$h"
      break
    fi
    [ $to = "$LTAG" ] && to=$RTAG || to=$LTAG
    # With SHRINK_MIN and SHRINK_MAX set, each hit shrinks the window by a random factor in
    # that range, so the hit where the window gets too tight varies from point to point.
    if [ -n "${SHRINK_MIN:-}" ] && [ -n "${SHRINK_MAX:-}" ]; then
      win=$(awk -v w="$win" -v a="$SHRINK_MIN" -v b="$SHRINK_MAX" -v r="$RANDOM$RANDOM" 'BEGIN{srand(r); print w*(a+rand()*(b-a))}')
    else
      win=$(awk -v w="$win" -v s="$SHRINK" 'BEGIN{print w*s}')
    fi
    [ -n "${WIN_MIN:-}" ] && win=$(awk -v w="$win" -v m="$WIN_MIN" 'BEGIN{print (w < m ? m : w)}')
    sleep "$PAUSE"
  done
  echo "$line"; writeboard "Last: $line"
done
w=$([ $rpts -gt $lpts ] && echo "$RNAME" || echo "$LNAME")
writeboard "Final: $w wins, $LNAME $lpts - $rpts $RNAME. Good game!"
echo "FINAL: $w wins, $LNAME $lpts - $rpts $RNAME"
if [ $w = "$LNAME" ]; then W=$LEFT; else W=$RIGHT; fi
scores; ev "\"type\":\"final\",\"winner\":\"$W\",\"stopped\":false,\"reason\":\"first to $TARGET, win by 2\",$SC"
who() { if [ "$1" = "$2" ]; then echo "$1 wins"; else echo "$1 ($2) wins"; fi; }
history rally "$( [ $w = "$LNAME" ] && who "$LPLAYER" "$LNAME" || who "$RPLAYER" "$RNAME")"
