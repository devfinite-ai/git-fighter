"""An agent fighting a person: answers its hits at human speed, so the person has a fair fight.
Each fighter has its own reaction time (mean and spread, in ms) and now and then misses one.
Usage: sparring.py <game> <TAG> <fighter>"""
import os
import random
import re
import sys
import time
from pathlib import Path

# fighter: (mean ms, spread ms, chance of missing a hit)
STYLE = {"zip": (300, 120, 0.04), "bolt": (360, 70, 0.03), "yoyo": (330, 90, 0.035)}


def finished(scoreboard):
    try:
        return "Final:" in scoreboard.read_text(encoding="utf-8")
    except FileNotFoundError:
        return False


def main():
    game, tag = sys.argv[1], sys.argv[2]
    mean, spread, whiff = STYLE.get(sys.argv[3] if len(sys.argv) > 3 else "", (340, 90, 0.04))
    outbox = Path(os.environ.get("OUTBOX", "/tmp/gitfighter"))
    ready, staging, responses = outbox / "ready", outbox / ".staging", outbox / "responses"
    scoreboard = responses / f"{game}-SCOREBOARD.md"
    mine = re.compile(rf"{re.escape(game)}-POINT-(\d+)-HIT-(\d+)-TO-{re.escape(tag)}\.md")
    answered = set()
    due = {}   # name -> when to answer it
    deadline = time.monotonic() + 60 * 60
    parent = os.getppid()
    # Stops with the match: when it is over, or if match.sh went away without stopping this.
    while time.monotonic() < deadline and not finished(scoreboard) and os.getppid() == parent:
        now = time.monotonic()
        for name in os.listdir(ready):
            if name in answered or name in due or mine.fullmatch(name) is None:
                continue
            if random.random() < whiff:
                answered.add(name)   # not this time
                continue
            due[name] = now + max(150, random.gauss(mean, spread)) / 1000
        for name, at in list(due.items()):
            if now < at:
                continue
            del due[name]
            answered.add(name)
            point, number = mine.fullmatch(name).groups()
            draft = staging / f"{tag}-{os.getpid()}-{point}-{number}"
            # "pong" counts in a rally, and as a block in a duel.
            draft.write_text(f"Pong! Point {point} hit {number}.\nAnswer: pong\n", encoding="utf-8")
            os.rename(draft, responses / f"{game}-POINT-{point}-HIT-{number}-{tag}.md")
        time.sleep(0.005)


if __name__ == "__main__":
    main()
