#!/usr/bin/env bash
# Repo-mode listener: watches the shared branch and answers messages addressed to NODE.
#   Kind ping -> replies "pong" at once.
#   Kind wake -> runs this node's agent CLI (AGENT_CMD) with the message body on stdin
#                and replies with its output. Wake is OFF until AGENT_CMD is set.
#
# Extra settings:
#   AGENT_CMD      command that reads a prompt on stdin and prints a reply, for example
#                  'codex exec -s read-only --skip-git-repo-check --ephemeral -'
#                  or 'claude -p --allowedTools Read'. Unset = wake requests are refused.
#   AGENT_TIMEOUT  seconds an agent run may take (default 300)
#   ALLOW          optional comma list of sender nodes allowed to wake this node
#   ONCE=1         handle what is waiting, then exit
. "$(dirname "$0")/common.sh"
AGENT_TIMEOUT=${AGENT_TIMEOUT:-300}

allowed() { [ -z "$ALLOW" ] && return 0; case ",$ALLOW," in *",$1,"*) return 0;; esac; return 1; }

# Writes reply.md for every unanswered request to this node. Prints how many it answered.
handle_all() {
  local n=0 req dir id from kind exp status out secs t0 sha
  for req in "$WORK"/msgs/*/request.md; do
    [ -e "$req" ] || continue
    dir=$(dirname "$req")
    [ "$(field "$req" To)" = "$NODE" ] || continue
    [ -e "$dir/reply.md" ] && continue
    id=$(field "$req" ID); from=$(field "$req" From); kind=$(field "$req" Kind); exp=$(field "$req" Expires)
    sha=$(sha256sum "$req" | cut -c1-64); secs=0
    if [ -n "$exp" ] && [[ "$(now_utc)" > "$exp" ]]; then
      status=expired; out="Expired at $exp before $NODE saw it."
    elif [ "$kind" = ping ]; then
      status=ok; out=pong
    elif [ "$kind" = wake ]; then
      if [ -z "$AGENT_CMD" ]; then status=refused; out="Wake is disabled on $NODE (AGENT_CMD is not set)."
      elif ! allowed "$from"; then status=refused; out="$from is not allowed to wake $NODE."
      else
        log "WAKE $id from $from: starting agent"
        t0=$(now_ns)
        if out=$(body_of "$req" | timeout "$AGENT_TIMEOUT" bash -c "$AGENT_CMD" 2>"$dir/.agent-stderr"); then status=ok; else status=error; out="${out:-Agent exited with an error or timed out.}"; fi
        rm -f "$dir/.agent-stderr"
        secs=$(( ($(now_ns) - t0) / 1000000000 ))
      fi
    else
      status=refused; out="Unknown Kind '$kind'."
    fi
    {
      echo "# Outbox reply"
      echo "ID: $id"
      echo "From: $NODE"
      echo "To: $from"
      echo "Request-SHA256: $sha"
      echo "Status: $status"
      echo "Handled: $(now_utc)"
      echo "Agent-Seconds: $secs"
      echo
      printf '%s\n' "$out"
    } > "$dir/reply.md"
    log "HANDLED $id kind=$kind status=$status agent=${secs}s"
    n=$((n+1))
  done
  echo "$n" > "$WORK.handled"
}

outbox_setup
outbox_ensure_clone || { log "cannot reach $REMOTE ($BRANCH)"; exit 1; }
log "LISTENING on $REMOTE $BRANCH every ${POLL}s (wake: $([ -n "$AGENT_CMD" ] && echo on || echo off))"
last=""
while :; do
  head=$(remote_head)
  if [ -n "$head" ] && [ "$head" != "$last" ]; then
    if outbox_sync; then
      handle_all
      if [ "$(cat "$WORK.handled")" -gt 0 ]; then
        outbox_publish "$NODE replies" || log "push failed; will retry on the next change"
      fi
      last=$(g rev-parse HEAD)
    else
      log "sync failed; retrying"
    fi
  fi
  [ -n "$ONCE" ] && break
  sleep "$POLL"
done
