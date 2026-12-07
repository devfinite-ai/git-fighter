# Git Fighter event log for the bash referees (sourced by rally21.sh and race21.sh).
# Appends one JSON object per line to $EV (<outbox>/runs/<game>/events.jsonl); the contract
# is docs/EVENTS.md. referee.log is separate and unchanged: the terminal court reads that.
# No forks on the hot path: the time comes from $EPOCHREALTIME and is converted to UTC with
# arithmetic (Git Bash's own %z offset can disagree with Windows, so local time is not used).

# ev_time: sets EVT to the current UTC time as ISO 8601 with milliseconds.
ev_time() {
  local e=$EPOCHREALTIME s f z era doe yoe y doy mp dd m r
  s=${e%[.,]*}; f=${e#*[.,]}; f=${f}000; f=${f:0:3}
  z=$(( s / 86400 + 719468 )); r=$(( s % 86400 ))
  era=$(( z / 146097 )); doe=$(( z - era * 146097 ))
  yoe=$(( (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365 ))
  y=$(( yoe + era * 400 )); doy=$(( doe - (365 * yoe + yoe / 4 - yoe / 100) ))
  mp=$(( (5 * doy + 2) / 153 )); dd=$(( doy - (153 * mp + 2) / 5 + 1 ))
  m=$(( mp < 10 ? mp + 3 : mp - 9 )); (( m <= 2 )) && y=$(( y + 1 ))
  printf -v EVT '%04d-%02d-%02dT%02d:%02d:%02d.%sZ' "$y" "$m" "$dd" $(( r / 3600 )) $(( r % 3600 / 60 )) $(( r % 60 )) "$f"
}
# ev_str: sets JS to a JSON string literal for $1.
ev_str() { local s=${1//\\/\\\\}; s=${s//\"/\\\"}; JS="\"$s\""; }
# ev_num: a number, or null when empty.
ev_num() { if [ -n "$1" ]; then JN=$1; else JN=null; fi; }
# ev '"type":"serve","point":3': appends {"v":1,"t":"...", <fields>}. Retries the append, so a
# reader holding the file open (the stage bridge) can never cost a line.
ev() {
  local i
  ev_time
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
    printf '{"v":1,"t":"%s",%s}\n' "$EVT" "$1" >> "$EV" 2>/dev/null && return 0
    sleep 0.02
  done
  return 0
}
