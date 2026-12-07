#!/usr/bin/env bash
# Send one repo-mode message and, by default, wait for the reply.
# Usage: send.sh <to-node> <ping|wake> [body...]
#   WAIT     seconds to wait for the reply (default 120; 0 = don't wait)
#   EXPIRES  minutes until the request expires (default 10)
# Round-trip time is measured on this node's own clock only, so clock differences
# between machines never matter.
. "$(dirname "$0")/common.sh"
to=${1:?usage: send.sh <to-node> <ping|wake> [body...]}; kind=${2:?ping or wake}; shift 2
body=${*:-ping}
WAIT=${WAIT:-120}; EXPIRES=${EXPIRES:-10}

outbox_setup
outbox_ensure_clone || { log "cannot reach $REMOTE ($BRANCH)"; exit 1; }
outbox_sync || { log "sync failed"; exit 1; }

id="$(date -u +%Y%m%dT%H%M%SZ)-$NODE-$RANDOM"
mkdir -p "$WORK/msgs/$id"
{
  echo "# Outbox request"
  echo "ID: $id"
  echo "From: $NODE"
  echo "To: $to"
  echo "Kind: $kind"
  echo "Created: $(now_utc)"
  echo "Expires: $(date -u -d "+$EXPIRES min" +%Y-%m-%dT%H:%M:%SZ)"
  echo
  printf '%s\n' "$body"
} > "$WORK/msgs/$id/request.md"
sha=$(sha256sum "$WORK/msgs/$id/request.md" | cut -c1-64)
t0=$(now_ns)
outbox_publish "$NODE asks $to: $kind" || { log "push failed"; exit 1; }
tpush=$(( ($(now_ns) - t0) / 1000000 ))
log "SENT $id ($kind to $to) in ${tpush}ms"
[ "$WAIT" = 0 ] && exit 0

last=$(g rev-parse HEAD); end=$(( $(date +%s) + WAIT ))
while [ "$(date +%s)" -lt "$end" ]; do
  head=$(remote_head)
  if [ -n "$head" ] && [ "$head" != "$last" ]; then
    outbox_sync; last=$(g rev-parse HEAD)
    r="$WORK/msgs/$id/reply.md"
    if [ -e "$r" ]; then
      rtt=$(( ($(now_ns) - t0) / 1000000 ))
      if [ "$(field "$r" Request-SHA256)" = "$sha" ]; then match=yes; else match="NO (reply is for a different request)"; fi
      log "REPLY from $(field "$r" From): status=$(field "$r" Status), round trip ${rtt}ms, fingerprint match: $match"
      body_of "$r"
      exit 0
    fi
  fi
  sleep 1
done
log "NO REPLY within ${WAIT}s"
exit 2
