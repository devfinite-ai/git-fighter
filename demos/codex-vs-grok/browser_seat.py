"""Holds a seat for a person playing from a browser. The stage (PlayRoom) writes their returns,
so this only waits, like a player at the table, until the match is over. Usage: browser_seat.py <game> <TAG>"""
import os
import sys
import time
from pathlib import Path


def main():
    game = sys.argv[1]
    scoreboard = Path(os.environ.get("OUTBOX", "/tmp/gitfighter")) / "responses" / f"{game}-SCOREBOARD.md"
    deadline = time.monotonic() + 60 * 60
    while time.monotonic() < deadline:
        try:
            if "Final:" in scoreboard.read_text(encoding="utf-8"):
                return
        except FileNotFoundError:
            pass
        time.sleep(0.5)


if __name__ == "__main__":
    main()
