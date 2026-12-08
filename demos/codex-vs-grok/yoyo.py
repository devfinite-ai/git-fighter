"""Yoyo (Claude) on Linux: returns every hit tagged CLAUDE. Same rules as zip.py and bolt.py
(BRIEF-ZIP.md, BRIEF-BOLT.md). Usage: yoyo.py <game>"""
import os
import re
import sys
import time
from pathlib import Path

TAG = "CLAUDE"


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
