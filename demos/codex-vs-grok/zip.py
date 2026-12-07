import os
from pathlib import Path
import re
import sys
import tempfile
import time


def main():
    game = sys.argv[1]
    outbox = Path(os.environ.get("OUTBOX", "/tmp/gitfighter"))
    ready = outbox / "ready"
    staging = outbox / ".staging"
    responses = outbox / "responses"
    scoreboard = responses / f"{game}-SCOREBOARD.md"
    hit_pattern = re.compile(
        rf"{re.escape(game)}-POINT-(?P<point>\d+)-HIT-(?P<hit>\d+)-TO-CODEX\.md"
    )
    answered = set()
    deadline = time.monotonic() + 15 * 60

    while time.monotonic() < deadline:
        try:
            if "Final:" in scoreboard.read_text(encoding="utf-8"):
                return
        except FileNotFoundError:
            pass

        for name in os.listdir(ready):
            if time.monotonic() >= deadline:
                return
            if name in answered:
                continue
            match = hit_pattern.fullmatch(name)
            if match is None:
                continue

            point = match["point"]
            hit = match["hit"]
            response = responses / f"{game}-POINT-{point}-HIT-{hit}-CODEX.md"
            if not response.exists():
                with tempfile.NamedTemporaryFile(
                    mode="w", encoding="utf-8", dir=staging, prefix="CODEX-", delete=False
                ) as reply:
                    reply.write(f"Pong! Point {point} hit {hit}.\nAnswer: pong\n")
                os.rename(reply.name, response)
            answered.add(name)

        time.sleep(0.005)


if __name__ == "__main__":
    main()
