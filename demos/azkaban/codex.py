#!/usr/bin/env python3
import argparse
import math
import os
import random
import shutil
import signal
import sys
import time

BG = (8, 7, 20)
ROAD = (13, 12, 28)
INK = (109, 58, 168)
LILAC = (202, 146, 255)
VIOLET = (148, 81, 224)
GOLD = (255, 205, 126)
WINDOW = (53, 29, 79)

BUS = (
    '      .________________________.',
    '     /__________________________\\',
    '     | [::] [::] [::] [::] |:: /|',
    '     |==========================|',
    '     | [::] [::] [::] [::] |:: /|',
    '     |==========================|',
    '     | [::] [::] [::] [::] |:: /|__',
    '     |______ KNIGHT BUS __________o|',
    '      |__(O)______________(O)_____|',
)


def mix(a, b, fraction):
    return tuple(int(x + (y - x) * fraction) for x, y in zip(a, b))


def frame(w, h, t, rain):
    phase = t % 10
    rush = math.exp(-((phase - 5.6) / 1.15) ** 2)
    travel = phase * 1.25 - math.sin(phase * math.tau / 10) * .66
    horizon = int(h * .40)
    center = w * (.51 + .065 * math.sin(phase * math.tau / 10))
    grid = []
    for y in range(h):
        if y < horizon:
            bg = mix(BG, (22, 14, 39), y / horizon)
        else:
            bg = mix((22, 16, 39), ROAD, (y - horizon) / (h - horizon))
        grid.append([(' ', bg, bg)] * w)

    def dot(x, y, char, fg, bg=None):
        x, y = int(x), int(y)
        if 0 <= x < w and 0 <= y < h:
            grid[y][x] = (char, fg, grid[y][x][2] if bg is None else bg)

    def line(x, y, chars, color, bg=None):
        for i, char in enumerate(chars):
            dot(x + i, y, char, color, bg)

    skyline_shift = int(phase * 4)
    for i in range(-1, w // 4 + 2):
        x = i * 4 - skyline_shift % 4
        seed = (i + skyline_shift // 4) % 10
        roof = horizon - 1 - (seed * 17 + seed * seed * 3) % max(2, horizon - 2)
        for dx in range(3):
            dot(x + dx, roof, '_' if dx != 1 else '^', (44, 32, 66))
            for y in range(roof + 1, horizon):
                lit = (seed * 23 + y * 11 + dx * 5) % 17 == 0
                dot(x + dx, y, '.' if lit else ' ', (116, 82, 114), (15, 12, 29))

    for i in range(18):
        z = (i / 18 + travel * .48) % 1
        depth = z * z
        y = horizon + depth * (h - horizon)
        spread = 2 + depth * w * .60
        shade = mix((51, 35, 76), (132, 101, 162), z)
        for side in (-1, 1):
            x = center + side * spread
            dot(x, y, '/' if side < 0 else '\\', shade)
            dot(center + side * spread * .37, y, '_' if z > .65 else '.', shade)
            if i % 3 == 0:
                lamp_h = 1 + int(z * h * .30)
                tip = int(y) - lamp_h
                for j in range(1, lamp_h):
                    dot(x, tip + j, '|', mix(shade, BG, .28))
                line(x - 1, tip, '.o.', mix((93, 59, 92), GOLD, z))
                for j in range(1, 1 + int(z * 4)):
                    line(x - j // 2 + ((i + j) % 2), y + j, '~' * j,
                         mix((46, 29, 64), GOLD, z / (1 + j * .9)))

    for i in range(4):
        z = (phase * .50 + i / 4 + .15 * math.sin(phase * math.tau / 10)) % 1
        side = -1 if i % 2 else 1
        x = center + side * (4 + z * z * w * (.31 - .075 * rush))
        y = horizon + z * z * (h - horizon + 3)
        red = mix((84, 36, 75), (255, 69, 111), z)
        if z > .40:
            line(x - 2, y - 1, ' ___ ', (106, 76, 128))
            line(x - 2, y, '[o=o]', red, (36, 19, 44))
            line(x - 2, y + 1, '~   ~', mix(ROAD, red, .5))
        else:
            line(x - 1, y, '. .', red)

    for rx, ry, speed, light in rain[:min(len(rain), w * h // 8)]:
        y = (ry + phase * speed / 10) % 1 * h
        x = ((rx - phase / 10) * w - y * .35) % w
        dot(x, y, '/' if light > .58 else '.', mix((32, 31, 58), (102, 96, 145), light))

    arrival = .5 - .5 * math.cos(phase * math.tau / 10)
    bx = int(center - 20 - 4 * arrival + rush * math.sin(phase * math.tau * 1.6) * 2)
    by = min(h - 12, max(2, int(h * (.39 - .06 * arrival) + .65 * math.sin(phase * math.tau * 1.4))))
    for j in range(1, min(6, h - by - len(BUS))):
        for k in range(29):
            if (k * 13 + j * 7 + int(phase * 24)) % 11 < 5:
                color = mix(ROAD, VIOLET if k < 23 else GOLD, .54 / j)
                dot(bx + k + (j % 3), by + len(BUS) + j - 1, '~', color)

    for j, row in enumerate(BUS):
        for k, char in enumerate(row):
            if char == ' ' and (k < len(row) - len(row.lstrip()) or k >= len(row.rstrip())):
                continue
            body = mix((43, 19, 77), (91, 41, 148), .65 - j * .055 + .25 * rush)
            color = INK
            if char in '|_=./\\':
                color = LILAC if j in (0, 1, 7) else VIOLET
            elif char in '[]:':
                body = WINDOW
                color = GOLD if char == ':' else LILAC
            elif char == 'o':
                body, color = (115, 67, 115), (255, 240, 179)
            elif char == 'O':
                body, color = (15, 10, 25), (154, 133, 182)
            elif char.isalpha():
                color = GOLD
            dot(bx + k, by + j, char, color, body)

    for j in range(3):
        for k in range(1, 10 + int(rush * 7)):
            x = bx + BUS[7].index("o") + k
            y = by + 7 + j + k // 7
            if (k + j + int(phase * 21)) % 3:
                dot(x, y, '-' if j < 2 else '~', mix(ROAD, GOLD, .60 / (1 + k * .21 + j)))

    if rush > .18:
        # Side mirrors skim past the bus while spray catches its headlamp.
        for side in (-1, 1):
            gap = int((1 - rush) * 10)
            x = bx + (1 - gap if side < 0 else 38 + gap)
            y = by + 7 + int((phase - 5.6) * 2)
            car = mix((55, 39, 69), (164, 123, 166), rush)
            line(x - 2, y, ' /_\\ ', car)
            line(x - 2, y + 1, '[o=o]', mix(car, GOLD, .62), (38, 25, 48))
            line(x - 2, y + 2, '~ ~ ~', mix(ROAD, car, .65))
            for j in range(5):
                dot(x + side * (j + 3), y + 2 + j // 2,
                    '.' if j % 2 else '~', mix(ROAD, VIOLET, rush / (1 + j * .4)))

    title = ' T H E   K N I G H T   B U S '
    line((w - len(title)) // 2, 0, title, LILAC, BG)
    caption = 'LONDON AFTER MIDNIGHT'
    line((w - len(caption)) // 2, h - 1, caption, (127, 105, 159), ROAD)

    chunks = []
    last_fg = last_bg = None
    for y, row in enumerate(grid):
        chunks.append(f'\x1b[{y + 1};1H')
        for char, fg, bg in row[:w - 1 if y == h - 1 else w]:
            codes = []
            if char != " " and fg != last_fg:
                codes.append(f'38;2;{fg[0]};{fg[1]};{fg[2]}')
                last_fg = fg
            if bg != last_bg:
                codes.append(f'48;2;{bg[0]};{bg[1]};{bg[2]}')
                last_bg = bg
            if codes:
                chunks.append(f'\x1b[{";".join(codes)}m')
            chunks.append(char)
    return ''.join(chunks)


def stop(_signum, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=float, default=45)
    args = parser.parse_args()
    if not math.isfinite(args.seconds) or args.seconds < 0:
        parser.error('--seconds must be finite and nonnegative')

    rng = random.Random(732)
    rain = [(rng.random(), rng.random(), rng.randint(3, 10), rng.random())
            for _ in range(2200)]
    signal.signal(signal.SIGTERM, stop)
    stream = sys.stdout
    start = time.monotonic()
    tick = start
    try:
        stream.write('\x1b[?1049h\x1b[?25l\x1b[?7l')
        while (now := time.monotonic()) - start < args.seconds:
            try:
                w, h = os.get_terminal_size(stream.fileno())
            except OSError:
                w, h = shutil.get_terminal_size((80, 24))
            stream.write(frame(w, h, now - start, rain))
            stream.flush()
            tick = max(tick + 1 / 15, time.monotonic())
            time.sleep(max(0, min(tick, start + args.seconds) - time.monotonic()))
    except KeyboardInterrupt:
        pass
    finally:
        stream.write('\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l')
        stream.flush()


if __name__ == '__main__':
    main()
