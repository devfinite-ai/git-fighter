#!/usr/bin/env bash
# Shared setup for repo-mode Outbox: messages travel as commits on one branch of a
# shared git remote (the NAS). Every node keeps its own private working clone.
#
# Settings (environment):
#   NODE    this node's name, e.g. my-pc-claude (required)
#   REMOTE  shared remote (required)
#   BRANCH  message branch (default: outbox/repo-mode)
#   WORK    this node's private clone (default: ~/.outbox-repo/<NODE>)
#   POLL    seconds between remote checks (default: 3)

REMOTE=${REMOTE:?set REMOTE to the shared git remote}
BRANCH=${BRANCH:-outbox/repo-mode}
NODE=${NODE:?set NODE to this node name, for example my-pc-claude}
WORK=${WORK:-$HOME/.outbox-repo/$NODE}
POLL=${POLL:-3}

now_utc() { date -u +%Y-%m-%dT%H:%M:%SZ; }
now_ns() { date +%s%N; }
field() { tr -d '\r' < "$1" | sed -n "s/^$2: *//p" | head -1; }
body_of() { tr -d '\r' < "$1" | sed '1,/^$/d'; }
log() { echo "$(date +%H:%M:%S) [$NODE] $*"; }

# Git runs with a private global config: the user's own config is included unchanged,
# plus a safe.directory entry for the shared remote only. The NAS reports a folder owner
# this PC cannot map, so git would otherwise refuse it. The user's real global config is
# never modified.
outbox_setup() {
  mkdir -p "$(dirname "$WORK")"
  OUTBOX_CFG="$WORK.gitconfig"
  if [ ! -f "$OUTBOX_CFG" ]; then
    {
      echo "[include]"
      echo "	path = ~/.gitconfig"
      echo "[safe]"
      echo "	directory = $REMOTE"
      echo "[core]"
      echo "	autocrlf = false"
    } > "$OUTBOX_CFG"
  fi
  export GIT_CONFIG_GLOBAL="$OUTBOX_CFG"
  export GIT_TERMINAL_PROMPT=0
}

# Commits carry the node name, not a personal identity.
g() { git -C "$WORK" -c user.name="$NODE" -c user.email="$NODE@outbox.invalid" -c core.autocrlf=false "$@"; }

remote_head() { git ls-remote "$REMOTE" "refs/heads/$BRANCH" 2>/dev/null | cut -f1; }

# Clone the message branch, creating it on the remote the first time.
outbox_ensure_clone() {
  [ -d "$WORK/.git" ] && return 0
  if [ -n "$(remote_head)" ]; then
    git clone -q --single-branch --branch "$BRANCH" "$REMOTE" "$WORK" || return 1
  else
    git init -q "$WORK" && g checkout -q --orphan "$BRANCH" || return 1
    mkdir -p "$WORK/msgs"
    cat > "$WORK/README.md" <<'EOF'
# Outbox repo-mode message branch

Each message is a folder `msgs/<ID>/`. Its requester writes `request.md`, and the
node named in its `To:` line writes `reply.md`. Nobody edits another node's file.
Created by git-fighter outbox-protocol/repo-mode. See that folder's README for the protocol.
EOF
    touch "$WORK/msgs/.keep"
    printf '* -text\n' > "$WORK/.gitattributes"   # byte-exact files, so request fingerprints match on every OS
    g add -A && g commit -q -m "Start outbox repo-mode branch" && g remote add origin "$REMOTE" || return 1
    if ! g push -q origin "HEAD:$BRANCH" 2>/dev/null; then
      # Another node created the branch first: use theirs.
      rm -rf "$WORK"; git clone -q --single-branch --branch "$BRANCH" "$REMOTE" "$WORK" || return 1
    fi
  fi
}

outbox_sync() { g pull -q --rebase --autostash origin "$BRANCH"; }

# Commit and push, retrying when another node pushed first. Each node only adds its
# own files, so the rebase never conflicts.
outbox_publish() {
  g add -A msgs && g commit -q -m "$1" || return 1
  local i
  for i in 1 2 3 4 5 6; do
    g push -q origin "HEAD:$BRANCH" 2>/dev/null && return 0
    outbox_sync || return 1
  done
  return 1
}
