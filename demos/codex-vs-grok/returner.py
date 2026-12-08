"""Plays for a fighter with no agent of its own (Michael, Ashley): returns every hit with its tag.
Same rules as zip.py and bolt.py (BRIEF-ZIP.md, BRIEF-BOLT.md). Usage: returner.py <game> <TAG>"""
import os
import re
import sys
import time
from pathlib import Path

TAG = sys.argv[2]


def finished(scoreboard):
    try:
        return "Final:" in scoreboard.read_text(encoding="utf-8")
    except FileNotFoundError:
        return False


def main():
    game = sys.argv[1]
    outbox = Path(os.environ.get("OUTBOX", "/tmp/gitfighter"))
    ready, staging, responses = outbox / "ready", outbox / ".staging", outbox / "responses"
    scoreboard = responses / f"{game}-SCOREBOARD.md"
    mine = re.compile(rf"{re.escape(game)}-POINT-(\d+)-HIT-(\d+)-TO-{TAG}\.md")
    answered = set()
    deadline = time.monotonic() + 15 * 60

    while time.monotonic() < deadline and not finished(scoreboard):
        for name in os.listdir(ready):
            hit = mine.fullmatch(name)
            if hit is None or name in answered:
                continue
            answered.add(name)
            point, number = hit.groups()
            draft = staging / f"{TAG}-{os.getpid()}-{point}-{number}"
            draft.write_text(f"Pong! Point {point} hit {number}.\nAnswer: pong\n", encoding="utf-8")
            os.rename(draft, responses / f"{game}-POINT-{point}-HIT-{number}-{TAG}.md")
        time.sleep(0.005)


if __name__ == "__main__":
    main()
