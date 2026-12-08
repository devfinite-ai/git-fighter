#!/usr/bin/env python3
"""Git Fighter arena: the ASCII fighters play the live match in a terminal.

Usage: arena.py [game]     follows <outbox>/runs/<game>/events.jsonl (default: the newest game)
OUTBOX changes the outbox folder (default /tmp/gitfighter). Ctrl+C leaves. Only reads files.
"""
import json, os, shutil, sys, time
from pathlib import Path

OUTBOX = Path(os.environ.get("OUTBOX", "/tmp/gitfighter"))
PLAYERS = Path(__file__).resolve().parents[2] / "players"
RGB = {"Magenta": (232, 110, 232), "Yellow": (250, 214, 80), "Green": (110, 220, 130),
       "Blue": (110, 160, 255), "Red": (255, 110, 110)}
GRAY, WHITE, RED, DIM = (95, 95, 105), (240, 240, 240), (255, 95, 95), (140, 140, 150)
ARTW = 25
FLIP = str.maketrans("/\\()[]<>{}", "\\/)(][><}{")


def load(pid, mirror=False):
    meta = json.loads((PLAYERS / pid / "player.json").read_text())
    art = [l.ljust(ARTW)[:ARTW] for l in (PLAYERS / pid / "fighter.txt").read_text().splitlines()]
    if mirror:  # the right-hand fighter faces the table
        art = [l[::-1].translate(FLIP) for l in art]
    return {"id": pid, "name": meta["name"].upper(), "agent": meta["agent"],
            "rgb": RGB.get(meta["color"], WHITE), "art": art}


class Game:
    def __init__(self, name):
        self.name, self.left, self.right = name, load("zip"), load("bolt", True)
        self.score, self.target, self.log = [0, 0], None, []
        self.rally, self.window, self.ms = 0, None, [None, None]
        self.ball = None      # (from side, to side, start time)
        self.winner = self.final = None
        self.status = "Players to the table..."

    def side(self, pid):
        return 0 if pid == self.left["id"] else 1

    def feed(self, e, now):
        k = e["type"]
        if k == "game_on":
            self.left, self.right = load(e["left"]), load(e["right"], True)
            self.target, self.status = e["target"], "RALLY ON!"
        elif k == "serve":
            self.rally, self.winner, self.ms = 0, None, [None, None]
            to = self.side(e["to"]) if e["to"] != "both" else 1
            self.ball = (1 - to, to, now)
            self.status = f"Point {e['point']}"
        elif k == "hit":
            s = self.side(e["player"])
            self.rally, self.window, self.ms[s] = e["hit"], e["window_ms"], e["ms"]
            self.ball = (s, 1 - s, now)
        elif k == "point":
            self.score = [e["scores"]["left"], e["scores"]["right"]]
            self.ball = None
            if e["winner"]:
                self.winner = self.side(e["winner"])
                who = (self.left, self.right)[self.winner]
                self.status = f"POINT {who['name']}!"
                self.log.append((who["rgb"], f"{e['point']:>2}. {who['name']}  {e.get('hits', 0)} hits  ({e['reason']})"))
            else:
                self.status = "Replay"
        elif k == "final":
            self.ball, self.final = None, True
            self.score = [e["scores"]["left"], e["scores"]["right"]]
            self.winner = self.side(e["winner"]) if e["winner"] else None
            self.status = "GAME STOPPED" if self.winner is None else f"{(self.left, self.right)[self.winner]['name']} WINS!"


def frame(g, cols, rows, now):
    """One screen as a list of rows, each a list of (char, rgb)."""
    g_ = [[(" ", WHITE)] * cols for _ in range(rows)]

    def put(y, x, text, rgb):
        for i, c in enumerate(text):
            if c != " " and 0 <= y < rows and 0 <= x + i < cols:
                g_[y][x + i] = (c, rgb)

    def mid(y, text, rgb):
        put(y, (cols - len(text)) // 2, text, rgb)

    L, R = g.left, g.right
    put(0, 1, f"{L['name']} ({L['agent']})", L["rgb"])
    t = f"{R['name']} ({R['agent']})"
    put(0, cols - len(t) - 1, t, R["rgb"])
    mid(0, "G I T   F I G H T E R", WHITE)
    mid(2, f"{g.score[0]}  -  {g.score[1]}", WHITE)
    mid(3, f"first to {g.target}, win by 2" if g.target else g.name, DIM)
    top, beat = 5, int(now * 5) % 2
    for s, p in enumerate((L, R)):
        lost = g.winner is not None and g.winner != s
        hop = 1 if (g.winner == s and beat) else 0
        swing = 1 if (g.ball and g.ball[0] == s and now - g.ball[2] < 0.12) else 0
        x = swing if s == 0 else cols - ARTW - swing
        for i, line in enumerate(p["art"]):
            put(top + i - hop, x, line, GRAY if lost else p["rgb"])
    a, b = ARTW + 1, cols - ARTW - 2     # the table, between the fighters
    floor = top + len(L["art"]) - 1
    ty = floor - 4
    if b - a > 8:
        put(ty, a, "=" * (b - a + 1), (90, 170, 220))
        put(ty - 1, (a + b) // 2, "|", WHITE)
        for y in range(ty + 1, floor + 1):
            put(y, a + 2, "|", GRAY); put(y, b - 2, "|", GRAY)
        if g.ball:
            f, to, t0 = g.ball
            k = min(1.0, (now - t0) / 0.24)
            q = k if f == 0 else 1 - k
            put(ty - 2 - round(8 * k * (1 - k)), round(a + q * (b - a)), "O", WHITE)
        col = WHITE if g.winner is None else (L, R)[g.winner]["rgb"]
        mid(top, g.status, col)
        if g.rally:
            mid(ty + 2, f"rally {g.rally}", WHITE)
        if g.window is not None and not g.final:
            mid(ty + 3, f"window {g.window} ms", RED if g.window < 20 else DIM)
    y = floor + 2
    room = max(0, rows - y)
    for i, (rgb, text) in enumerate(g.log[-room:] if room else []):
        put(y + i, 1, text[:cols - 2], rgb)
    return g_


def paint(g_):
    out, last = ["\x1b[H"], None
    for n, row in enumerate(g_):
        if n:
            out.append("\r\n")
        for c, rgb in row[:-1]:
            if c != " " and rgb != last:
                out.append("\x1b[38;2;%d;%d;%dm" % rgb); last = rgb
            out.append(c)
        out.append("\x1b[K")
    return "".join(out)


def newest():
    logs = sorted(OUTBOX.glob("runs/*/events.jsonl"), key=lambda p: p.stat().st_mtime)
    return logs[-1].parent.name if logs else None


def main():
    fixed = sys.argv[1] if len(sys.argv) > 1 else None
    g, pos, size = None, 0, None
    sys.stdout.write("\x1b[?1049h\x1b[?25l")
    try:
        while True:
            name = fixed or newest() or "waiting for a game"
            if g is None or g.name != name:
                g, pos = Game(name), 0
            f = OUTBOX / "runs" / name / "events.jsonl"
            if f.exists():
                with f.open("rb") as h:
                    h.seek(pos); data = h.read()
                data = data[:data.rfind(b"\n") + 1]   # leave a half-written last line for next time
                pos += len(data)
                for line in data.splitlines():
                    g.feed(json.loads(line), time.time())
            now_size = shutil.get_terminal_size()
            if now_size != size:
                size = now_size; sys.stdout.write("\x1b[2J")
            sys.stdout.write(paint(frame(g, size.columns, size.lines, time.time())))
            sys.stdout.flush()
            time.sleep(0.05)
    except KeyboardInterrupt:
        pass
    finally:
        sys.stdout.write("\x1b[0m\x1b[?25h\x1b[?1049l")


if __name__ == "__main__":
    main()
