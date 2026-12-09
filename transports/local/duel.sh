#!/usr/bin/env bash
# Duel: a fight with health bars, rounds and knockouts, played over the same files as the rally.
# Each strike is a request file to the defender, who must answer inside a window:
#   - inside the first COUNTER share of the window: a COUNTER, it hurts the attacker a little,
#   - inside the window: a BLOCK, no damage,
#   - late or no answer: the strike LANDS, and the longer the exchange the harder it hits.
# After a counter or a block the defender strikes back, with a tighter window. A landed strike
# ends the exchange. A fighter at 0 health is knocked out and loses the round; the first to win
# TARGET rounds wins the duel. Any player script that answers "Answer: pong" can fight: an
# "Answer: block" counts the same.
# WIN_MIN (ms, default none) is a floor the window never shrinks below: for people playing. After
# two clinches in a round (nobody gives way), the floor goes for the rest of it: sudden death.
d=${OUTBOX:?set OUTBOX to the outbox folder (the Referee does this)}
G=${G:-HOME-NETWORK-DUEL}; WIN0=${WIN0:-300}; SHRINK=${SHRINK:-0.85}; PAUSE=${PAUSE:-0.25}
GAP=${GAP:-3}; MAXHITS=${MAXHITS:-60}; TARGET=${TARGET:-2}; HP=${HP:-100}
COUNTER=${COUNTER:-25}   # percent of the window that counts as a counter
LNAME=${LEFT_NAME:-Codex}; LTAG=${LEFT_TAG:-CODEX}; LPLAYER=${LEFT_PLAYER:-Zip}
RNAME=${RIGHT_NAME:-Claude}; RTAG=${RIGHT_TAG:-CLAUDE}; RPLAYER=${RIGHT_PLAYER:-Yoyo}
LEFT=${LEFT:-zip}; RIGHT=${RIGHT:-yoyo}
lrounds=0; rrounds=0; c=0; round=0; mkdir -p "$d/.staging" "$d/ready" "$d/responses"
board=$d/responses/$G-SCOREBOARD.md
RUN=$d/runs/$G; mkdir -p "$RUN"; EV=$RUN/events.jsonl
. "$(dirname "$0")/events.sh"
ns() { date -r "$1" +%s%N; }
# Now in ns from bash's own clock: no process per check while waiting for an answer.
now_ns() { local e=${EPOCHREALTIME/[.,]/}; NOW=$(( 10#$e * 1000 )); }
ok() { [ -e "$1" ] && tr -d '\r' < "$1" | grep -qxE 'Answer: (pong|block)'; }
writeboard() { { echo "# Duel: scoreboard"; echo; echo "$LNAME $lrounds - $rrounds $RNAME (rounds)"; echo; echo "$1"; } > "$board"; }
history() {
  local h=$d/responses/GIT-FIGHTER-HISTORY.md score="$lrounds - $rrounds"
  [ -f "$h" ] || printf '# Git Fighter match history\n\n| Finished | Match | Game | First to | Score (%s - %s) | Result |\n|---|---|---|---|---|---|\n' "$LPLAYER" "$RPLAYER" > "$h"
  [[ $(<"$h") == *"Score ($LPLAYER - $RPLAYER)"* ]] || score="$LPLAYER $lrounds - $rrounds $RPLAYER"
  printf '| %s | %s | %s | %s | %s | %s |\n' "$(date '+%Y-%m-%d %H:%M')" "$G" duel "$TARGET rounds" "$score" "$1" >> "$h"
}
tid() { if [ "$1" = "$LTAG" ]; then TID=$LEFT; else TID=$RIGHT; fi; }
other() { if [ "$1" = "$LTAG" ]; then echo "$RTAG"; else echo "$LTAG"; fi; }
nameof() { if [ "$1" = "$LTAG" ]; then echo "$LNAME"; else echo "$RNAME"; fi; }
hurt() { if [ "$1" = "$LTAG" ]; then lhp=$(( lhp - $2 )); [ $lhp -lt 0 ] && lhp=0; else rhp=$(( rhp - $2 )); [ $rhp -lt 0 ] && rhp=0; fi; }
state() { ST="\"hp\":{\"left\":$lhp,\"right\":$rhp},\"scores\":{\"left\":$lrounds,\"right\":$rrounds}"; }
shrink() {
  if [ -n "${SHRINK_MIN:-}" ] && [ -n "${SHRINK_MAX:-}" ]; then
    win=$(awk -v w="$win" -v a="$SHRINK_MIN" -v b="$SHRINK_MAX" -v r="$RANDOM$RANDOM" 'BEGIN{srand(r); print w*(a+rand()*(b-a))}')
  else
    win=$(awk -v w="$win" -v s="$SHRINK" 'BEGIN{print w*s}')
  fi
  [ -n "$floor" ] && win=$(awk -v w="$win" -v m="$floor" 'BEGIN{print (w < m ? m : w)}')
}

writeboard "Fight!"
echo "DUEL ON"
ev "\"type\":\"game_on\",\"game\":\"$G\",\"mode\":\"duel\",\"target\":$TARGET,\"left\":\"$LEFT\",\"right\":\"$RIGHT\",\"window_ms\":$WIN0,\"hp\":$HP"
while [ $lrounds -lt $TARGET ] && [ $rrounds -lt $TARGET ]; do
  round=$((round+1)); lhp=$HP; rhp=$HP; clinches=0; floor=${WIN_MIN:-}
  state; ev "\"type\":\"round\",\"round\":$round,$ST"
  writeboard "Round $round: fight!"
  # The first attacker alternates each round, then each exchange.
  (( round % 2 )) && att=$LTAG || att=$RTAG
  while [ $lhp -gt 0 ] && [ $rhp -gt 0 ]; do
    c=$((c+1)); sleep "$GAP"
    win=$WIN0; h=0
    while :; do
      h=$((h+1)); def=$(other "$att"); wms=$(awk -v w="$win" 'BEGIN{printf "%d", w}')
      name=$G-POINT-$c-HIT-$h-TO-$def.md; tmp=$d/.staging/$name; req=$d/ready/$name
      r=$d/responses/$G-POINT-$c-HIT-$h-$def.md
      cat > "$tmp" <<REQ
# Duel, round $round, exchange $c, strike $h, to $def

- Task ID: $G-POINT-$c-HIT-$h
- Assignee: $def
- Response: outbox/responses/$G-POINT-$c-HIT-$h-$def.md
- Window: $wms ms
- Health: $LNAME $lhp - $rhp $RNAME

Challenge: $(nameof "$att") strikes. Block it in time (the faster, the better: a counter).
Return with two lines:
Block! Exchange $c strike $h.
Answer: block
REQ
      now_ns; t0=$NOW; mv "$tmp" "$req"
      limit=$(( wms * 1000000 ))
      while :; do
        [ -e "$r" ] && break
        now_ns; [ $(( NOW - t0 )) -gt $(( limit + 1000000000 )) ] && break
        sleep 0.005
      done
      lms=""; result=hit
      if ok "$r" || { sleep 0.05; ok "$r"; }; then
        lat=$(( $(ns "$r") - t0 ))
        [ $lat -lt 0 ] && [ $lat -gt -10000000 ] && lat=0
        lms=$(( lat / 1000000 ))
        if [ $lat -ge 0 ] && [ $lat -le $limit ]; then
          if [ $(( lat * 100 )) -le $(( limit * COUNTER )) ]; then result=counter; else result=block; fi
        fi
      fi
      case $result in
        counter) dmg=4; hurt "$att" $dmg; dmgd=$att;;
        block) dmg=0; dmgd=$att;;
        hit) dmg=$(( 15 + 2 * (h - 1) )); [ $dmg -gt 35 ] && dmg=35; hurt "$def" $dmg; dmgd=$def;;
      esac
      tid "$att"; A=$TID; tid "$def"; D=$TID; tid "$dmgd"; T=$TID
      ev_num "$lms"; state
      ev "\"type\":\"strike\",\"round\":$round,\"exchange\":$c,\"hit\":$h,\"attacker\":\"$A\",\"player\":\"$D\",\"ms\":$JN,\"window_ms\":$wms,\"result\":\"$result\",\"damage\":$dmg,\"to\":\"$T\",$ST"
      [ $lhp -le 0 ] || [ $rhp -le 0 ] && break
      [ $result = hit ] && { att=$def; break; }   # the one who was hit starts the next exchange
      if [ $h -ge $MAXHITS ]; then
        # Nobody gives way: both tire. Never a knockout from this.
        [ $lhp -gt 5 ] && lhp=$((lhp-5)); [ $rhp -gt 5 ] && rhp=$((rhp-5))
        clinches=$((clinches+1)); sd=false; [ $clinches -ge 2 ] && { floor=""; sd=true; }
        state; ev "\"type\":\"clinch\",\"round\":$round,\"exchange\":$c,\"sudden_death\":$sd,$ST"
        break
      fi
      att=$def; shrink; sleep "$PAUSE"
    done
    writeboard "Round $round: $LNAME $lhp - $rhp $RNAME health"
  done
  if [ $lhp -le 0 ]; then rrounds=$((rrounds+1)); W=$RIGHT; wn=$RNAME; else lrounds=$((lrounds+1)); W=$LEFT; wn=$LNAME; fi
  state; ev "\"type\":\"ko\",\"round\":$round,\"winner\":\"$W\",$ST"
  echo "KO: $wn takes round $round. $LNAME $lrounds - $rrounds $RNAME"
  writeboard "KO! $wn takes round $round."
done
if [ $lrounds -gt $rrounds ]; then W=$LEFT; w=$LNAME; wp=$LPLAYER; else W=$RIGHT; w=$RNAME; wp=$RPLAYER; fi
writeboard "Final: $w wins the duel, $LNAME $lrounds - $rrounds $RNAME. Good fight!"
echo "FINAL: $w wins, $LNAME $lrounds - $rrounds $RNAME"
state; ev "\"type\":\"final\",\"winner\":\"$W\",\"stopped\":false,\"reason\":\"first to $TARGET round$([ $TARGET = 1 ] || echo s)\",$ST"
if [ "$wp" = "$w" ]; then history "$w wins"; else history "$wp ($w) wins"; fi
