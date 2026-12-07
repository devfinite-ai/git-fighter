#!/usr/bin/env python3
"""The Patronus: a silver stag charges across a frozen lake and scatters a ring of Dementors."""
import sys, time, math, random, signal, shutil

CYCLE = 16.0
STAG_A = [
    "          \\Y/ \\Y/ ",
    "           \\\\_//  ",
    " ~=._______( o >  ",
    "  (          \\_/  ",
    "   \\_  ____  _/   ",
    "    |\\ \\  / /|    ",
    "   /  \\ \\/ /  \\   ",
]
STAG_B = STAG_A[:5] + [
    "    \\ \\| ||/ /    ",
    "     \\_| ||_/     ",
]
DEM = [" .-. ", "(   )", "/)|(\\", " ~^~ "]
DEM2 = [" .-. ", "(   )", "\\)|(/", " ^~^ "]


def clamp(v):
    return 0 if v < 0 else (255 if v > 255 else int(v))


def smooth(a, b, x):
    if x <= a: return 0.0
    if x >= b: return 1.0
    x = (x - a) / (b - a)
    return x * x * (3 - 2 * x)


def main():
    secs = 45.0
    args = sys.argv[1:]
    if "--seconds" in args:
        try: secs = float(args[args.index("--seconds") + 1])
        except (ValueError, IndexError): pass
    out = sys.stdout
    def term(*_): raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, term)
    rnd = random.Random(7)
    stars = [(rnd.random(), rnd.random() * 0.55, rnd.random()) for _ in range(140)]
    parts = []
    out.write("\x1b[?1049h\x1b[?25l\x1b[48;2;3;4;10m\x1b[2J")
    out.flush()
    start = time.time()
    last_size = None
    burst_done = -1
    try:
        while True:
            now = time.time() - start
            if now >= secs: break
            W, H = shutil.get_terminal_size((80, 24))
            W = max(W, 20); H = max(H, 8)
            pre = ""
            if (W, H) != last_size:
                pre = "\x1b[48;2;3;4;10m\x1b[2J"; last_size = (W, H)
            cyc = int(now // CYCLE); t = now % CYCLE
            hz = int(H * 0.56)
            cx, cy = W * 0.56, hz - 3.0
            # --- timeline ---
            dread = smooth(0, 4, t) * (1 - smooth(9, 11, t))       # dementor closeness / frost
            run = smooth(4.0, 9.0, t)                                # stag progress
            stag_on = smooth(3.6, 4.6, t) * (1 - smooth(11.5, 13.5, t))
            bt = t - 9.0                                             # burst time
            fade = smooth(0, 1.0, t) * (1 - smooth(15.0, 16.0, t))
            wandx, wandy = W * 0.08, hz + 1.5
            sx = wandx + (cx - wandx) * run
            sy = hz - 3 + (0 if run < 1 else -min(2.0, max(0, bt) * 4) * (1 - smooth(10, 12, t)))
            gallop = math.sin(now * 14)
            sy += -0.6 * abs(gallop) * (1 if 0 < run < 1 else 0)
            # lights: (x, y, intensity, radius)
            lights = []
            flick = 0.5 + 0.5 * math.sin(now * 23) * math.sin(now * 7.3)
            wand = (0.25 + 0.5 * flick) * smooth(1.5, 3.8, t) * (1 - smooth(9, 12, t)) + 0.6 * smooth(3.4, 4.0, t) * (1 - smooth(4.0, 5.5, t))
            lights.append((wandx, wandy, wand, 3.5))
            if stag_on > 0:
                lights.append((sx + 9, sy + 3, 1.1 * stag_on, 11.0))
            R = bt * (W * 0.12 + bt * W * 0.05) if bt > 0 else -1
            ring_i = 1.6 * math.exp(-bt * 0.9) if bt > 0 else 0
            flash = 1.4 * math.exp(-max(0, bt) * 2.2) if bt > 0 else 0
            moon = 0.25 + 0.75 * smooth(10, 13, t)
            mx, my = W * 0.84, H * 0.16
            # particles
            if cyc != burst_done and bt > 0:
                burst_done = cyc
                for _ in range(260 if W * H > 3000 else 140):
                    a = rnd.random() * 6.283; s = rnd.random() ** 0.5 * (W * 0.35)
                    parts.append([cx, cy, math.cos(a) * s, math.sin(a) * s * 0.45, 1.0 + rnd.random() * 1.6, 0])
            if 0 < run < 1 or (stag_on > 0.3 and bt > 0):
                for _ in range(3):
                    parts.append([sx + 1 + rnd.random() * 3, sy + 2 + rnd.random() * 4, -3 - rnd.random() * 6, (rnd.random() - 0.5) * 2, 0.6 + rnd.random() * 0.8, 1])
            if 1.5 < t < 9.5 and rnd.random() < 0.4 * dread:
                a = rnd.random() * 6.283
                parts.append([cx + math.cos(a) * W * 0.3, cy + math.sin(a) * H * 0.25, -math.sin(a) * 4, math.cos(a) * 2, 1.5, 2])
            dt = 1 / 15
            np_ = []
            for p in parts:
                p[0] += p[2] * dt; p[1] += p[3] * dt; p[4] -= dt
                p[2] *= 0.96; p[3] = p[3] * 0.96 + (0.3 if p[5] == 0 else 0) * dt
                if p[4] > 0 and -5 < p[0] < W + 5 and -5 < p[1] < H + 5: np_.append(p)
            parts = np_[-900:]
            # --- buffers ---
            bg = [[None] * W for _ in range(H)]
            ch = [[" "] * W for _ in range(H)]
            fg = [[None] * W for _ in range(H)]
            dark = 1 - 0.45 * dread
            for y in range(H):
                rowb = bg[y]; rowc = ch[y]; rowf = fg[y]
                below = y >= hz
                for x in range(W):
                    if below:
                        d = (y - hz) / max(1, H - hz)
                        r = 8 + 6 * d; g = 13 + 8 * d; b = 22 + 10 * d
                        sh = math.sin(x * 0.21 + y * 1.7) * math.sin(x * 0.05 - y * 0.6)
                        r += 3 * sh; g += 4 * sh; b += 6 * sh
                        ly = 2 * hz - y  # reflection
                    else:
                        d = y / max(1, hz)
                        r = 3 + 6 * d; g = 4 + 8 * d; b = 10 + 16 * d
                        ly = y
                    gl = 0.0
                    for (lx, lyy, li, lr) in lights:
                        if li <= 0: continue
                        dx = x - lx; dy = (y - lyy) * 2
                        gl += li / (1 + (dx * dx + dy * dy) / (lr * lr))
                        if below:
                            dy2 = (ly - lyy) * 2
                            gl += 0.35 * li / (1 + (dx * dx * 0.5 + dy2 * dy2 * 3) / (lr * lr))
                    if R > 0:
                        dx = x - cx; dy = (y - cy) * 2
                        dd = math.sqrt(dx * dx + dy * dy)
                        gl += ring_i * math.exp(-((dd - R) / 3.0) ** 2) + flash / (1 + dd * dd / 300)
                    mdx = x - mx; mdy = (y - my) * 2
                    mg = moon * 0.5 / (1 + (mdx * mdx + mdy * mdy) / 30)
                    if below:
                        mg += moon * 0.12 * math.exp(-(mdx / 3) ** 2) * (0.6 + 0.4 * math.sin(y * 2.3 + now * 3 + x))
                    r = r * dark + gl * 70 + mg * 60
                    g = g * dark + gl * 90 + mg * 65
                    b = b * dark + gl * 120 + mg * 80
                    rowb[x] = (r, g, b)
                    h = (x * 73856093 ^ y * 19349663) & 1023
                    if below:
                        if h < 70:
                            rowc[x] = "·" if h < 40 else ("─" if h < 58 else "˙")
                            k = 1.6 + gl * 1.5 + (0.6 if (h + int(now * 6)) % 37 == 0 else 0)
                            rowf[x] = (r * k + 10, g * k + 14, b * k + 20)
                    elif mdx * mdx + mdy * mdy < 9 * moon * moon * 1.0 and moon > 0.2:
                        rowc[x] = "●" if mdx * mdx + mdy * mdy < 4 else "○"
                        rowf[x] = (200 * moon + 30, 210 * moon + 30, 230 * moon + 30)
            for (sxn, syn, ph) in stars:
                x = int(sxn * W); y = int(syn * H)
                if y < hz - 1 and ch[y][x] == " ":
                    tw = 0.5 + 0.5 * math.sin(now * (1 + ph * 3) + ph * 50)
                    v = (60 + 140 * tw * ph) * (1 - 0.6 * dread)
                    ch[y][x] = "✦" if ph > 0.93 else ("+" if ph > 0.75 else "·")
                    fg[y][x] = (v * 0.9, v * 0.95, v + 20)
            # horizon line / far shore
            for x in range(W):
                hh = int(1.5 + 1.5 * math.sin(x * 0.13) + math.sin(x * 0.37 + 1))
                for k in range(max(0, hh)):
                    y = hz - 1 - k
                    if 0 <= y < H:
                        bg[y][x] = (5, 7, 12); ch[y][x] = "▲" if k == hh - 1 and (x * 7) % 5 == 0 else " "
                        fg[y][x] = (10, 16, 20)
            # frost creeping from edges
            fr = dread * min(W, H * 2) * 0.22
            if fr > 0.5:
                for y in range(H):
                    for x in range(W):
                        e = min(x, W - 1 - x, (y) * 2, (H - 1 - y) * 2)
                        n = ((x * 31 + y * 17) * 2654435761 >> 7) % 100 / 100
                        if e < fr * (0.6 + 0.6 * n):
                            ch[y][x] = "*" if n > 0.8 else ("✶" if n > 0.7 else ("·" if n > 0.35 else "░"))
                            fg[y][x] = (120 + 80 * n, 150 + 70 * n, 190 + 60 * n)
                            br, bgc, bb = bg[y][x]
                            bg[y][x] = (br + 10, bgc + 14, bb + 22)
            # dementors
            nd = 9
            spin = now * 0.35
            for i in range(nd):
                a = spin + i * 6.283 / nd
                base = (1.25 - 0.55 * smooth(0, 4, t)) * 1.0
                if bt > 0:
                    base += bt * bt * 0.8 + bt * 0.6
                rx = base * W * 0.36; ry = base * H * 0.26
                dxp = cx + math.cos(a) * rx; dyp = cy + math.sin(a) * ry + math.sin(now * 2 + i) * 0.8
                vis = smooth(0, 1.5, t) * (1 - smooth(9.2, 11, t))
                if vis <= 0.02: continue
                spr = DEM if int(now * 4 + i) % 2 else DEM2
                for j, line in enumerate(spr):
                    yy = int(dyp) - 2 + j
                    if not (0 <= yy < H): continue
                    for k, c in enumerate(line):
                        xx = int(dxp) - 2 + k
                        if c == " " or not (0 <= xx < W): continue
                        v = 30 + 50 * vis
                        ch[yy][xx] = c; fg[yy][xx] = (v, v + 4, v + 12)
                        br, bgc, bb = bg[yy][xx]
                        bg[yy][xx] = (br * 0.4, bgc * 0.4, bb * 0.45)
            # stag
            if stag_on > 0.02:
                spr = STAG_A if (gallop > 0 or run >= 1) else STAG_B
                for j, line in enumerate(spr):
                    yy = int(round(sy)) - 2 + j
                    if not (0 <= yy < H): continue
                    for k, c in enumerate(line):
                        xx = int(sx) + k
                        if c == " " or not (0 <= xx < W): continue
                        sh = 0.75 + 0.25 * math.sin(now * 9 - k * 0.5 + j)
                        v = stag_on * sh
                        ch[yy][xx] = c
                        fg[yy][xx] = (200 * v + 40, 225 * v + 30, 255 * v + 20)
            # particles
            for p in parts:
                x = int(p[0]); y = int(p[1])
                if 0 <= x < W and 0 <= y < H:
                    l = min(1.0, p[4])
                    if p[5] == 2:
                        ch[y][x] = "~"; fg[y][x] = (40 * l + 20, 44 * l + 20, 60 * l + 25); continue
                    ch[y][x] = "✦" if l > 0.8 else ("*" if l > 0.5 else ("+" if l > 0.3 else "·"))
                    fg[y][x] = (170 * l + 60, 200 * l + 50, 255 * l)
                    br, bgc, bb = bg[y][x]
                    bg[y][x] = (br + 25 * l, bgc + 32 * l, bb + 45 * l)
            # caption-less vignette & render
            buf = [pre, "\x1b[H"]
            lastb = lastf = None
            for y in range(H):
                buf.append("\x1b[%d;1H" % (y + 1))
                vy = 1 - 0.35 * abs(y / H - 0.5) * 2
                rb = bg[y]; rc = ch[y]; rf = fg[y]
                for x in range(W - 1 if y == H - 1 else W):
                    vx = vy * (1 - 0.3 * (abs(x / W - 0.5) * 2) ** 2) * fade
                    r, g, b = rb[x]
                    bc = (clamp(r * vx), clamp(g * vx), clamp(b * vx))
                    if bc != lastb:
                        buf.append("\x1b[48;2;%d;%d;%dm" % bc); lastb = bc
                    c = rc[x]
                    if c != " ":
                        f = rf[x]
                        fc = (clamp(f[0] * vx), clamp(f[1] * vx), clamp(f[2] * vx))
                        if fc != lastf:
                            buf.append("\x1b[38;2;%d;%d;%dm" % fc); lastf = fc
                    buf.append(c)
            out.write("".join(buf)); out.flush()
            el = time.time() - start - now
            time.sleep(max(0.0, 1 / 15 - el))
    except KeyboardInterrupt:
        pass
    finally:
        out.write("\x1b[0m\x1b[?25h\x1b[?1049l"); out.flush()


if __name__ == "__main__":
    main()
