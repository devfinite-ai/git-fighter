#!/usr/bin/env python3
import argparse, math, shutil, signal, sys, time
def mix(a, b, t):
    t = 0.0 if t < 0 else 1.0 if t > 1 else t; return tuple(int(a[i]+(b[i]-a[i])*t) for i in range(3))
def ss(a, b, x):
    u = 0.0 if x <= a else 1.0 if x >= b else (x-a)/(b-a); return u*u*(3-2*u)
def clamp(v, a, b): return a if v < a else b if v > b else v
def cleanup():
    sys.stdout.write("\033[0m\033[?7h\033[?25h\033[?1049l"); sys.stdout.flush()
def stop(signum, frame): raise KeyboardInterrupt
def render(t):
    sz = shutil.get_terminal_size((80, 24))
    w, h = max(1, sz.columns), max(1, sz.lines)
    p = (t % 12.0) / 12.0
    frost = ss(0.08, 0.48, p) * (1 - ss(0.88, 0.98, p))
    grade = ss(0.36, 0.74, p) * (1 - ss(0.88, 0.98, p))
    grid = []
    for y in range(h):
        k = y / max(1, h - 1); m = math.exp(-((k - 0.36) ** 2) / 0.016)
        bg = (int(2+7*k+16*m), int(3+8*k+18*m), int(10+18*k+24*m))
        if k > 0.80: bg = mix(bg, (2, 3, 7), (k - 0.80) / 0.20)
        grid.append([(" ", bg, bg) for _ in range(w)])
    def put(x, y, ch, fg, bg=None):
        if 0 <= x < w and 0 <= y < h:
            o = grid[y][x]; grid[y][x] = (ch, fg, o[2] if bg is None else bg)
    sky = max(1, int(h * 0.40))
    for i in range(max(6, w // 4)):
        tw = 0.5 + 0.5 * math.sin(t * 2.1 + i * 1.7)
        if tw > 0.62:
            put((i*53+5)%w, (i*17+1)%sky, "*" if tw > 0.9 else ".", (int(140+90*tw), int(150+80*tw), int(170+70*tw)))
    mx, my = int(w*0.80), max(1, int(h*0.12))
    for dy in range(-3, 4):
        for dx in range(-5, 6):
            rr = math.hypot(dx*0.62, dy)
            if rr <= 1.7: put(mx+dx, my+dy, "@" if rr < 0.8 else "O", (232,230,206) if rr < 1.2 else (186,188,162))
            elif rr <= 3.6 and (dx+dy) % 2 == 0: put(mx+dx, my+dy, ".", (78, 86, 104))
    deck = clamp(int(h*0.62), min(4, h-1), h-1); span = max(10, w//7)
    for y in range(deck, h):
        ny = (y-deck) / max(1, h-1-deck)
        for x in range(w):
            dx, dyv = ((x%span)/span - 0.5)/0.34, (ny-0.02)/0.98
            if dx*dx + dyv*dyv < 1 and ny > 0.06:
                wave = 0.5+0.5*math.sin(t*0.7 + x*0.18 + ny*4)
                fog = (int(8+16*wave*(1-ny)), int(12+18*wave*(1-ny)), int(22+20*wave*(1-ny)))
                grid[y][x] = ("." if wave > 0.72 else " ", fog, (3, 4, 9))
            else:
                edge = (x%span) < 2 or (x%span) > span-3
                col = (72,70,78) if ny < 0.06 else ((58,56,64) if edge else ((46,44,52) if (x//2+y)%2 else (36,34,42)))
                grid[y][x] = ("#" if edge else "%", col, (24, 22, 28))
    y0, y1 = int(h*0.40), deck
    if y1-y0 < 4: y0 = max(0, y1-4)
    x0, x1, eng = int(w*0.04), int(w*0.96), max(8, int(w*0.15))
    body, body_d, roof, coal = (96,16,20), (48,8,12), (32,10,14), x0+eng+max(4, eng//3)
    for y in range(y0, y1):
        ry = (y-y0) / max(1, y1-y0-1)
        for x in range(x0, x1):
            loco = x < x0+eng
            if loco and ry < 0.22 and not (x0+2 <= x <= x0+eng-3): continue
            col, ch = (body_d if ry > 0.78 else body), "#"
            if ry < 0.16: ch, col = "=", roof
            elif loco and 0.22 <= ry <= 0.42: col = (132, 36, 40)
            elif not loco and x < coal: col = (28, 26, 30)
            grid[y][x] = (ch, col, col)
    for x in range(x0, x1):
        put(x, y0, "=", (128, 98, 46)); put(x, y1, "=", (84, 72, 46), (30, 24, 18))
    cab0 = x0+eng-max(3, eng//4)
    for y in range(max(0, y0-max(1, (y1-y0)//3)), y0):
        for x in range(cab0, x0+eng): put(x, y, "#", (70, 12, 16), (40, 8, 12))
    stack, top = x0+max(2, eng//5), max(0, y0-max(2, int(h*0.08)))
    for y in range(top, y0):
        put(stack, y, "#", (22,20,24), (12,12,14)); put(stack+1, y, "#", (16,14,18), (10,10,12))
    put(stack-1, top, "_", (48,44,48)); put(stack+2, top, "_", (48,44,48))
    for wx in range(x0+2, x1-1, max(4, w//18)): put(wx, y1, "O", (32,30,34), (8,8,12))
    wins, x = [cab0+1], coal+1
    while x < x1-2:
        wins.append(x); x += max(4, w//15)
    n_dem, scale = (3 if w < 100 else 4), clamp(int(h*0.30), 5, max(5, h//2))
    demos = []
    for i in range(n_dem):
        a0 = 0.34+i*0.05
        a = 0.0 if p < a0 else ((p-a0)/0.12 if p < a0+0.12 else (1.0 if p < 0.84 else ((0.95-p)/0.11 if p < 0.95 else 0.0)))
        enter, side = clamp(a*1.15, 0, 1), (-1 if i%2 == 0 else 1)
        anchor = wins[min(len(wins)-1, 1+i*max(1, len(wins)//n_dem))]
        cx = anchor + int((1-enter)*side*w*0.22) + int(math.sin(t*0.9+i*2)*1.4)
        cy = int((1-enter)*(-scale*0.4) + enter*(y0-scale*0.58)) + int(math.sin(t*1.25+i)*0.7)
        demos.append((cx, cy, a))
    def suck(x, y):
        s = 0.0
        for cx, cy, a in demos:
            if a > 0.04:
                d = math.hypot(x-cx, (y-(cy+scale*0.5))*2)
                s += a*max(0.0, 1-d/max(8.0, w*0.15))
        return clamp(s, 0.0, 1.0)
    lamp = (1-ss(0.64, 0.76, p)*(1-ss(0.90, 0.99, p))) * (1-0.75*suck(x0, (y0+y1)//2))
    ly = y0+max(1, (y1-y0)//2)
    put(x0, ly, "O", mix((30,40,52), (255,214,120), lamp))
    if lamp > 0.15:
        for i in range(1, 4): put(x0-i, ly, "-", mix((8,10,16), (180,130,50), lamp*(0.55-i*0.12)))
    for i, wx in enumerate(wins):
        start = 0.16+(len(wins)-1-i)*(0.44/max(1, len(wins)))
        lv = 1.0 if p < start else (0.0 if p > start+0.08 else 1-(p-start)/0.08)
        if 0 < lv < 1: lv = clamp(lv*(0.55+0.45*math.sin(t*28+i*2.2)), 0, 1)
        lv = max(lv*(1-0.90*suck(wx, (y0+y1)//2)), ss(0.90, 0.995, p))
        for yy in range(y0+1, y1):
            fr = clamp(frost*(0.35+0.65*(((wx*3+yy*5)%7)/6)), 0, 1)
            col = mix(mix((255,170,48), (168,204,214), max(fr, 1-lv)), (8,12,18), 1-max(lv, fr*0.82))
            ch = "*" if fr > 0.62 else ("#" if lv > 0.45 else ("+" if fr > 0.28 else "."))
            glow = max(lv, fr*0.7)
            put(wx, yy, ch, col, mix((40,8,12), col, 0.55*glow))
            if wx+1 < x1: put(wx+1, yy, ch, mix(col, (20,16,20), 0.3), mix((40,8,12), col, 0.38*glow))
            if lv > 0.3:
                for nx in (wx-1, wx+2):
                    if 0 <= nx < w:
                        o = grid[yy][nx]
                        grid[yy][nx] = (o[0], mix(o[1], col, 0.34*lv), mix(o[2], col, 0.2*lv))
    for i in range(8):
        age = (t*0.32+i/8)%1
        put(stack+int(age*(5+w*0.03))+int(math.sin(t+i)), top-int(age*max(2, top*0.85)),
            "O" if age < 0.25 else ("o" if age < 0.55 else "."), (int(120-70*age), int(126-70*age), int(138-50*age)))
    for i in range(max(10, w//2)):
        depth = i%3; px = int(i*41+t*(3+depth*3+i%4))%w; py = (i*11+depth)%h
        if y0 <= py < y1 and x0 <= px < x1: continue
        if grade < 0.25 and (i+int(t*2))%4 == 0: continue
        put(px, py, "." if depth == 0 else (":" if depth == 1 else "+"),
            mix((52+depth*16, 60+depth*14, 78+depth*12), (160,188,204), grade*0.55))
    for i, (cx, cy, a) in enumerate(demos):
        if a < 0.02: continue
        for dy in range(scale+2):
            ny = dy/max(1, scale)
            half = (0.22+ny*2.2) if ny < 0.15 else ((0.70-(ny-0.15)*0.35) if ny < 0.40 else (0.52+(ny-0.40)*1.2))
            half += 0.08*math.sin(t*3.2+dy*0.7+i)
            half_px = max(1, int(half*max(2.0, scale/3)))
            for dx in range(-half_px-1, half_px+2):
                x, y = cx+dx, cy+dy
                if not (0 <= x < w and 0 <= y < h): continue
                ad = abs(dx)
                if ad == half_px+1:
                    if (dx+dy+i)%2 == 0:
                        o = grid[y][x]
                        grid[y][x] = (".", (int(40+50*a), int(60+60*a), int(90+50*a)), mix(o[2], (3,5,12), 0.4*a))
                    continue
                if ad > half_px or (ny > 0.76 and (dx*5+dy*3+i*7)%6 == 0): continue
                if 0.18 < ny < 0.40 and ad <= max(0, half_px-1):
                    grid[y][x] = (" ", (0,0,0), (0,0,2)); continue
                edge = ad >= half_px
                col = (int(36+40*(1-ny)), int(48+36*(1-ny)), int(72+24*(1-ny))) if edge else (6,8,14)
                o = grid[y][x]
                grid[y][x] = ("@" if edge else ("#" if ny < 0.48 else "%") if a > 0.4 else "+", mix(o[1], col, a), mix(o[2], (2,3,8), a))
    if grade > 0.2:
        for i in range(int(w*grade*0.35)):
            put(int(i*89+t*16)%w, int(i*27+t*6)%h, "+" if i%4 else "*", (176,206,216))
    out, prev = ["\033[H"], None
    for y in range(h):
        if y: out.append(f"\033[{y+1};1H")
        for x in range(w - (y == h-1)):
            ch, fg, bg = grid[y][x]
            if grade and fg[0] < 200:
                fg = mix(fg, (fg[0]//3, fg[1]//3, min(255, fg[2])), grade*0.28)
                bg = mix(bg, (1, 2, 6), grade*0.30)
            if (fg, bg) != prev:
                prev = (fg, bg)
                out.append(f"\033[38;2;{fg[0]};{fg[1]};{fg[2]};48;2;{bg[0]};{bg[1]};{bg[2]}m")
            out.append(ch)
    return "".join(out)
def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--seconds", type=float, default=45); args = ap.parse_args()
    signal.signal(signal.SIGINT, stop); signal.signal(signal.SIGTERM, stop)
    sys.stdout.write("\033[?1049h\033[?25l\033[?7l"); sys.stdout.flush()
    t0 = time.perf_counter()
    try:
        while time.perf_counter()-t0 < args.seconds:
            now = time.perf_counter(); sys.stdout.write(render(now-t0)); sys.stdout.flush()
            time.sleep(max(0.0, 1/15 - (time.perf_counter()-now)))
    except KeyboardInterrupt:
        pass
    finally:
        cleanup()
if __name__ == "__main__":
    main()
