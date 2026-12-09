"""Stat duel: a fight decided by numbers, not reflexes. Two fighters (brands, products, stores, or
anything else) meet over a list of stats, one stat per exchange, and the stage plays it out like a
duel: health bars, strikes and a K.O. when one side is far ahead.

Input: a head-to-head file (docs/STAT-DUEL.md). Each stat gives both sides a normalised score from 0
to 1 (for example a percentile rank among their peers), so a small fighter that leads its niche can
still win. The gap (a minus b) decides each exchange:
  under 0.05      even: both block, no damage
  0.05 to 0.15    the leader strikes, the other blocks: chip damage
  over 0.15       a clean hit
  over 0.40       a critical hit (only when the stat's confidence is high)
Damage is round(gap x 35); a low-confidence stat does at most 10 and is marked with "?". A stat
missing for either side is skipped, never scored as 0. With no K.O., the fighter with more health
left wins on points; equal health is a draw. The same file always gives the same fight.

Writes <outbox>/runs/<game>/events.jsonl in the stage's event format (docs/EVENTS.md).
Usage: statduel.py <head-to-head.json> [--outbox DIR] [--game NAME] [--pace SECONDS]
"""
import argparse
import datetime
import json
import math
import os
import re
import sys
import time

HP = 100
MAX_BYTES = 256 * 1024
MAX_PACE = 10.0   # the stage treats a match as over after 15 s without an event
SAFE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,39}")
SAFE_GAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,79}")
ROSTER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "players")
COLORS = {"Magenta", "DarkMagenta", "Green", "DarkGreen", "Yellow", "DarkYellow", "Cyan", "DarkCyan",
          "Red", "DarkRed", "Blue", "DarkBlue", "White", "Gray", "DarkGray"}


class Bad(Exception):
    pass


def text(value, name, limit=60):
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > limit or any(ord(c) < 32 for c in value):
        raise Bad(f"{name} must be a string of at most {limit} characters")
    return value


def number(value, name):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or (
            isinstance(value, float) and not math.isfinite(value)) or abs(value) > 1e15:
        raise Bad(f"{name} must be a number or null")
    return value


def fighter(f, n):
    if isinstance(f, str):
        f = {"id": f}
    if not isinstance(f, dict) or not isinstance(f.get("id"), str) or not SAFE_ID.fullmatch(f["id"]):
        raise Bad(f"fighter {n} needs an id: lower-case letters, digits and dashes, at most 40")
    if os.path.isdir(os.path.join(ROSTER, f["id"])):
        raise Bad(f"fighter {n}'s id {f['id']} belongs to a player on the roster: pick another")
    color = f.get("color", "Cyan" if n == 1 else "Red")
    if color not in COLORS:
        raise Bad(f"fighter {n}'s color must be one of {', '.join(sorted(COLORS))}")
    return {"id": f["id"], "name": text(f.get("name"), f"fighter {n}'s name", 40) or f["id"], "color": color}


def load(path):
    if os.path.getsize(path) > MAX_BYTES:
        raise Bad(f"the file is over {MAX_BYTES // 1024} KB")
    with open(path, encoding="utf-8") as handle:
        try:
            h = json.load(handle)
        except RecursionError:
            raise Bad("the file is nested too deeply") from None
    if not isinstance(h, dict):
        raise Bad("the file must hold one JSON object")
    fs = h.get("fighters")
    if not isinstance(fs, list) or len(fs) != 2:
        raise Bad("fighters must list exactly two")
    a, b = fighter(fs[0], 1), fighter(fs[1], 2)
    if a["id"] == b["id"]:
        raise Bad("the two fighters must differ")
    rounds = h.get("rounds")
    if not isinstance(rounds, list) or not 1 <= len(rounds) <= 12:
        raise Bad("rounds must list 1 to 12 stats")
    stats = []
    for i, r in enumerate(rounds, 1):
        if not isinstance(r, dict):
            raise Bad(f"stat {i} must be an object")
        key = text(r.get("key"), f"stat {i}'s key", 40)
        if not key:
            raise Bad(f"stat {i} needs a key")
        sides = {}
        for s in ("a", "b"):
            v = r.get(s)
            if v is None:
                v = {}
            if not isinstance(v, dict):
                raise Bad(f"stat {i}'s {s} must be an object")
            norm = number(v.get("norm"), f"stat {i}'s {s}.norm")
            if norm is not None and not 0 <= norm <= 1:
                raise Bad(f"stat {i}'s {s}.norm must be from 0 to 1")
            sides[s] = {"raw": number(v.get("raw"), f"stat {i}'s {s}.raw"), "norm": norm}
        confidence = r.get("confidence", "high")
        if confidence not in ("high", "low"):
            raise Bad(f"stat {i}'s confidence must be high or low")
        stats.append({"key": key, "label": text(r.get("label"), f"stat {i}'s label", 40) or key.replace("_", " "),
                      "unit": text(r.get("unit"), f"stat {i}'s unit", 20) or "", "a": sides["a"], "b": sides["b"],
                      "confidence": confidence, "note": text(r.get("note"), f"stat {i}'s note", 160) or ""})
    period = h.get("period") if isinstance(h.get("period"), dict) else {}
    return {
        "fighters": (a, b),
        "stats": stats,
        "entity": text(h.get("entity_type"), "entity_type", 20) or "fighter",
        "scope": text(h.get("scope_label"), "scope_label", 80) or "",
        "as_of": text(period.get("as_of"), "period.as_of", 40),
    }


def outcome(stat):
    """What one stat does: (result, leader 'a'|'b'|None, damage, critical)."""
    na, nb = stat["a"]["norm"], stat["b"]["norm"]
    if na is None or nb is None:
        return "skip", None, 0, False
    gap = round(na - nb, 4)   # the same rounding as the event's margin, so 0.05 and 0.15 land as documented
    size = min(1.0, abs(gap))
    if size < 0.05:
        return "block", None, 0, False
    leader = "a" if gap > 0 else "b"
    damage = int(math.floor(size * 35 + 0.5))
    low = stat["confidence"] == "low"
    if low:
        damage = min(damage, 10)
    if size <= 0.15:
        return "block", leader, damage, False
    return "hit", leader, damage, size > 0.40 and not low


def fight(h, emit, pace):
    a, b = h["fighters"]
    ids = {"a": a["id"], "b": b["id"]}
    hp = {"a": HP, "b": HP}

    def state():
        return {"hp": {"left": hp["a"], "right": hp["b"]}, "scores": {"left": 0, "right": 0}}

    emit({"type": "game_on", "mode": "duel", "stats": True, "target": 1, "left": a["id"], "right": b["id"],
          "names": {"left": a["name"], "right": b["name"]}, "colors": {"left": a["color"], "right": b["color"]},
          "entity": h["entity"], "scope": h["scope"], "as_of": h["as_of"], "rounds": len(h["stats"]), "hp": HP})
    emit({"type": "round", "round": 1, **state()})
    ko = None
    for n, stat in enumerate(h["stats"], 1):
        time.sleep(pace)
        result, leader, damage, critical = outcome(stat)
        if leader is None:
            attacker = "a" if n % 2 else "b"   # even or skipped: the opening alternates
        else:
            attacker = leader
        defender = "b" if attacker == "a" else "a"
        if damage:
            hp[defender] = max(0, hp[defender] - damage)
        na, nb = stat["a"]["norm"], stat["b"]["norm"]
        emit({"type": "strike", "round": 1, "exchange": n, "hit": 1, "attacker": ids[attacker], "player": ids[defender],
              "ms": None, "window_ms": None, "result": result, "damage": damage, "to": ids[defender], "critical": critical,
              "metric": {"key": stat["key"], "label": stat["label"], "unit": stat["unit"],
                         "left": stat["a"]["raw"], "right": stat["b"]["raw"], "left_norm": na, "right_norm": nb,
                         "margin": None if na is None or nb is None else round(na - nb, 4),
                         "confidence": stat["confidence"], "note": stat["note"]},
              **state()})
        if hp[defender] == 0:
            ko = (attacker, stat["label"])
            break
    time.sleep(pace)
    if ko:
        winner = ko[0]
        emit({"type": "ko", "round": 1, "winner": ids[winner], **state(),
              "scores": {"left": int(winner == "a"), "right": int(winner == "b")}})
        reason = f"K.O. on {ko[1]}"
    elif hp["a"] != hp["b"]:
        winner = "a" if hp["a"] > hp["b"] else "b"
        reason = "a decision on points"
    else:
        winner = None
        reason = "a draw"
    emit({"type": "final", "winner": ids[winner] if winner else None, "stopped": False, "draw": winner is None,
          "reason": reason, "as_of": h["as_of"],
          "hp": {"left": hp["a"], "right": hp["b"]},
          "scores": {"left": int(winner == "a"), "right": int(winner == "b")}})
    return winner


def main(argv=None):
    p = argparse.ArgumentParser(description="Play a head-to-head of numbers as a Git Fighter duel.")
    p.add_argument("file")
    p.add_argument("--outbox", default=os.environ.get("OUTBOX", "/tmp/gitfighter"))
    p.add_argument("--game", default=None)
    p.add_argument("--pace", type=float, default=3.0, help=f"seconds between stats, 0 to {MAX_PACE:g} (0 writes it all at once)")
    args = p.parse_args(argv)
    if not 0 <= args.pace <= MAX_PACE:   # also refuses nan and inf
        print(f"statduel: --pace must be from 0 to {MAX_PACE:g} seconds", file=sys.stderr)
        return 2
    try:
        h = load(args.file)
    except (OSError, ValueError, Bad) as e:
        print(f"statduel: {e}", file=sys.stderr)
        return 2
    game = args.game or "GF-STAT-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    if not SAFE_GAME.fullmatch(game):
        print("statduel: --game must be letters, digits and dashes", file=sys.stderr)
        return 2
    run = os.path.join(args.outbox, "runs", game)
    os.makedirs(run, exist_ok=True)
    path = os.path.join(run, "events.jsonl")
    if os.path.exists(path):
        print(f"statduel: {path} already exists", file=sys.stderr)
        return 2

    def emit(fields):
        now = datetime.datetime.now(datetime.timezone.utc)
        line = {"v": 1, "t": now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"}
        if fields["type"] == "game_on":
            line["game"] = game
        line.update(fields)
        with open(path, "a", encoding="utf-8") as out:
            out.write(json.dumps(line, separators=(",", ":")) + "\n")

    winner = fight(h, emit, args.pace)
    a, b = h["fighters"]
    print(f"{game}: {(a if winner == 'a' else b)['name'] + ' wins' if winner else 'a draw'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
