import argparse, math, random, shutil, signal, sys, time
a = argparse.ArgumentParser(); a.add_argument('--seconds', type=float, default=45); T = a.parse_args().seconds
signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
R = random.Random(7); STARS = [(R.random(), R.random() ** 1.4, R.random() * 6) for _ in range(90)]
UP = [r"  \\          ", r"   \\   __   ", r"~~__\\_/ o>  ", r"  ~~\____/     ", r"     // \     "]
MID = [r"               ", r" ________  __  ", r"~~=======\/ o> ", r"  ~~\____/     ", r"     // \     "]
DOWN = [r"               ", r"          __   ", r"~~__/////_/ o> ", r"  ~/////_/     ", r"   /// // \   "]
def mix(p, q, t): t = max(0, min(1, t)); return tuple(int(x + (y - x) * t) for x, y in zip(p, q))
def frame(t, W, H):
    hz = int(H * .62); cyc = t % 15; dawn = .5 - .5 * math.cos(t / 15 * 2 * math.pi)
    g = [[(' ', (255, 255, 255), mix((4, 6, 20), mix((20, 24, 60), (120, 60, 70), dawn), (y / hz) ** 2)) for _ in range(W)] for y in range(hz)]
    def put(x, y, c, fg):
        if 0 <= x < W and 0 <= y < hz: g[y][x] = (c, fg, g[y][x][2])
    for sx, sy, ph in STARS:
        b = (.55 + .45 * math.sin(t * 2 + ph)) * (1 - .7 * dawn); put(int(sx * W), int(sy * hz * .8), '.' if b < .6 else '*', mix((20, 24, 50), (235, 240, 255), b))
    mx, my, r = W * .78, hz * .28, max(2.5, H * .11)
    for y in range(hz):
        for x in range(W):
            d = math.hypot((x - mx) / 2, y - my)
            if d < r * 2.6:
                c, f, b = g[y][x]; g[y][x] = (' ' if d < r else c, f, (238, 234, 208) if d < r else mix(b, (190, 190, 180), .35 * (1 - (d - r) / (r * 1.6)) ** 2))
    for x in range(W):
        for k, (amp, sp, col) in enumerate(((.26, 1.5, (24, 28, 52)), (.14, 4, (10, 13, 28)))):
            u = x / 14 + t * sp / 14 + k * 9; top = hz - int(hz * amp * (.6 + .4 * math.sin(u) * math.cos(u * .47))) - 1
            for y in range(max(0, top), hz): g[y][x] = (' ', col, col)
    cx = int(W * .16); ch = max(4, int(hz * .42))
    for tx, th, tw in ((0, .7, 5), (6, 1, 3), (10, .6, 8), (19, .85, 3)):
        for y in range(hz - int(ch * th), hz):
            for x in range(cx + tx, min(W, cx + tx + tw)):
                lit = (x * 7 + y * 13) % 9 == 0; g[y][x] = ('▪' if lit else ' ', (255, 196, 90), (7, 8, 18))
        put(cx + tx + tw // 2, hz - int(ch * th) - 1, '▲', (12, 13, 28))
    p = cyc / 15; bx = int(-18 + p * (W + 36)); by = int(hz * .5 - math.sin(p * math.pi) * hz * .34 + math.sin(p * 4 * math.pi) * hz * .2)
    by = min(by, hz - 6); art = (UP, MID, DOWN, MID)[int(t * 5) % 4]
    for i in range(14): put(bx - 2 - i * 2, by + 2 + int(math.sin(t * 4 + i) * 1.4), '·', mix((170, 200, 255), (20, 26, 60), i / 14))
    for j, row in enumerate(art):
        for i, c in enumerate(row):
            if c != ' ': put(bx + i, by + j, c, (255, 190, 70) if c in 'o>' else (205, 214, 232))
    put(bx + 6, by + 1, 'ò', (255, 225, 170))
    rows = [r[:] for r in g]
    for y in range(hz, H):
        d = y - hz; src = g[max(0, hz - 1 - int(d * hz / max(1, H - hz)))]; row = []
        for x in range(W):
            c, f, b = src[max(0, min(W - 1, x + int(math.sin(t * 2.4 + y * 1.3) * (1 + d * .25))))]; w = math.sin(x * .35 + t * 2 + y * 2.1) > .93
            row.append(('~' if w else c if d % 2 else ' ', (120, 150, 200) if w else mix(f, (6, 10, 28), .6), mix(b, (5, 10, 30), .5)))
        rows.append(row)
    for i, c in enumerate(' BUCKBEAK OVER THE BLACK LAKE '):
        if i + 2 < W: rows[H - 1][i + 2] = (c, (190, 205, 235), (5, 8, 22))
    out = ['\x1b[H']; 
    for y, row in enumerate(rows):
        last = None; out.append(f'\x1b[{y + 1};1H')
        for x, (c, f, b) in enumerate(row):
            if y == H - 1 and x == W - 1: break
            if (f, b) != last: out.append('\x1b[38;2;%d;%d;%d;48;2;%d;%d;%dm' % (f + b)); last = (f, b)
            out.append(c)
    return ''.join(out)
t0 = time.time(); sys.stdout.write('\x1b[?1049h\x1b[?25l')
try:
    while (t := time.time() - t0) < T:
        W, H = shutil.get_terminal_size(); sys.stdout.write(frame(t, max(20, W), max(10, H))); sys.stdout.flush(); time.sleep(max(0, 1 / 12 - (time.time() - t0 - t)))
except KeyboardInterrupt: pass
finally: sys.stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l'); sys.stdout.flush()
