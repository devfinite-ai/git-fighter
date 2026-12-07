import os
import re
import sys
import time

OUTBOX = os.environ.get("OUTBOX", "/tmp/gitfighter")
READY = os.path.join(OUTBOX, "ready")
STAGING = os.path.join(OUTBOX, ".staging")
RESPONSES = os.path.join(OUTBOX, "responses")


def main():
    game = sys.argv[1]
    hit_pattern = re.compile(
        rf"^{re.escape(game)}-POINT-(?P<point>\d+)-HIT-(?P<hit>\d+)-TO-GROK\.md$"
    )
    scoreboard = os.path.join(RESPONSES, f"{game}-SCOREBOARD.md")
    answered = set()
    deadline = time.monotonic() + 15 * 60
    seq = 0

    while time.monotonic() < deadline:
        try:
            with open(scoreboard, encoding="utf-8") as handle:
                if "Final:" in handle.read():
                    return
        except FileNotFoundError:
            pass

        try:
            names = os.listdir(READY)
        except FileNotFoundError:
            names = []

        pending = []
        for name in names:
            if name in answered:
                continue
            match = hit_pattern.fullmatch(name)
            if match is None:
                continue
            point = match["point"]
            hit = match["hit"]
            pending.append((int(point), int(hit), name, point, hit))

        pending.sort()
        for _point_n, _hit_n, name, point, hit in pending:
            if time.monotonic() >= deadline:
                return
            if not os.path.isfile(os.path.join(READY, name)):
                continue
            response = os.path.join(
                RESPONSES, f"{game}-POINT-{point}-HIT-{hit}-GROK.md"
            )
            if os.path.exists(response):
                answered.add(name)
                continue
            seq += 1
            stage = os.path.join(STAGING, f"GROK-{os.getpid()}-{seq}")
            body = f"Pong! Point {point} hit {hit}.\nAnswer: pong\n"
            fd = os.open(stage, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
            try:
                os.write(fd, body.encode("utf-8"))
            finally:
                os.close(fd)
            os.rename(stage, response)
            answered.add(name)

        time.sleep(0.005)


if __name__ == "__main__":
    main()
