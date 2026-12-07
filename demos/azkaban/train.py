#!/usr/bin/env python3
import argparse
import math
import os
import random
import shutil
import signal
import sys
import time

NIGHT = (7, 9, 19)
SKY = (18, 23, 38)
STONE = (30, 35, 48)
MORTAR = (52, 58, 73)
MIST = (105, 126, 145)
SCARLET = (119, 44, 58)
GOLD = (250, 193, 111)
ICE = (151, 210, 231)
HOOD = (4, 6, 13)
CYCLE = 13


def blend(a, b, amount):
    return tuple(round(x + (y - x) * amount) for x, y in zip(a, b))


def ease(lo, hi, value):
    x = max(0, min(1, (value - lo) / (hi - lo)))
    return x * x * (3 - 2 * x)


def draw(width, height, elapsed, stars):
    phase = elapsed % CYCLE
    deck = min(height - 5, max(11, int(height * .66)))
    roof = deck - 6
    grid = []
    for y in range(height):
        bg = blend(NIGHT, SKY, max(0, 1 - abs(y - roof) / max(7, deck)) * .85)
        grid.append([(' ', bg, bg)] * width)

    def put(x, y, glyph, fg, bg=None):
        x, y = int(x), int(y)
        if 0 <= x < width and 0 <= y < height:
            grid[y][x] = (glyph, fg, grid[y][x][2] if bg is None else bg)

    def write(x, y, glyphs, fg, bg=None):
        for n, glyph in enumerate(glyphs):
            put(x + n, y, glyph, fg, bg)

    for sx, sy, shine in stars[:min(len(stars), width * deck // 18)]:
        put(sx * width, sy * roof, '+' if shine > .95 else '.',
            blend(SKY, (134, 151, 174), shine * .64))

    moon_x = int(width * .77)
    moon_y = max(1, roof // 3)
    write(moon_x - 2, moon_y, '.--.', (72, 88, 115))
    write(moon_x - 3, moon_y + 1, "(    )", (153, 177, 198))
    write(moon_x - 2, moon_y + 2, "'--'", (105, 128, 157))

    for x in range(width):
        ridge = roof + int(2.2 * math.sin(x * .088) + 1.2 * math.sin(x * .24))
        for y in range(max(0, ridge), deck):
            put(x, y, '_' if y == ridge else ' ', (39, 49, 65), (13, 17, 29))

    arch = max(15, min(27, width // 4))
    for y in range(deck, height):
        for x in range(width):
            distance = abs((x + arch // 2) % arch - arch / 2) / (arch * .39)
            rise = (y - deck - 2) / max(2.6, (height - deck) * .5)
            inside = rise > 0 and distance < 1 and distance ** 2 + max(0, 1 - rise) ** 2 < 1
            if inside:
                if (x * 7 + y * 13 + int(phase * 38 / CYCLE)) % 19 < 3:
                    put(x, y, '~', (36, 50, 66))
                continue
            mortar = (x + 3 * (y % 2)) % 7 == 0
            glyph = '=' if y == deck else '_' if y == deck + 1 else ':' if mortar else '.'
            paint = blend(STONE, MORTAR, .72 if y < deck + 2 else .24)
            put(x, y, glyph, paint, STONE)

    fog_time = math.tau * phase / CYCLE
    for x in range(width):
        for y in range(max(0, roof - 2), height):
            wave = (math.sin(.21 * x + y * 1.12 + fog_time * 2)
                    + math.sin(.08 * x - y * .73 - fog_time))
            if wave > 1.12 and (x * 7 + y * 11) % 9 < 6:
                opacity = (wave - 1.1) * (.53 if y >= deck else .36)
                put(x, y, '~' if wave > 1.65 else '-', blend(SKY, MIST, opacity))

    cars = max(2, (width - 12) // 22)
    carriage_width = 18
    engine = (
        '  ____       _',
        '_/____\\_____| |',
        '|[:] |=========\\',
        '|____|__________|>',
        '  (O)--(O)--(O)',
    )
    light_x = len(engine[3]) - 1
    train_width = cars * carriage_width + len(engine[3])
    settled = (width - train_width) // 2 - 2
    approach = min(1, phase / 2.65)
    departure = ease(10.35, 12.85, phase)
    origin = round(settled - (settled + train_width + 12) * (1 - approach) ** 2
                   + (width - settled + 14) * departure)
    steam = (1 - approach) * .60 + departure * .65 + .25
    nose = origin + cars * carriage_width
    for j in range(30):
        offset = (j * .071 + phase * .58) % 1
        x = nose + 15 - offset * (8 + steam * 22)
        y = roof - offset * min(roof - 1, 7) + math.sin(j * 5) * offset * 1.4
        tint = blend(SKY, MIST, (1 - offset) * .44 * steam)
        put(x, y, '~' if j % 3 else '.', tint)

    cold = ease(3, 5.7, phase) * (1 - ease(8.8, 10.4, phase))
    for car in range(cars):
        x = origin + car * carriage_width
        write(x, roof, ' .--------------. ', (135, 74, 94))
        for y in range(roof + 1, roof + 5):
            write(x, y, '|                |', SCARLET, (44, 19, 31))
        write(x, roof + 4, '|================|', SCARLET, (51, 20, 31))
        wheel = 'O' if int(phase * 19) % 2 or 2.65 < phase < 10.35 else '*'
        write(x, roof + 5, f'  ({wheel})--------({wheel})  ', (106, 112, 128))
        for window in range(3):
            index = car * 3 + window
            extinguish = 4.35 + (cars * 3 - index - 1) * (1.85 / (cars * 3))
            relight = 8.65 + index * (.91 / (cars * 3))
            warmth = 1 - ease(extinguish, extinguish + .24, phase) + ease(relight, relight + .32, phase)
            frost = cold * (1 - .65 * warmth)
            wy = roof + 2
            wx = x + 1 + 5 * window
            glass = blend(blend((13, 19, 30), (112, 63, 38), warmth), (41, 75, 97), frost)
            light = blend(blend((62, 89, 109), GOLD, warmth), ICE, frost * .72)
            crystals = '*+' if frost > .61 else '.:' if frost > .26 else '::' if warmth > .5 else '  '
            write(wx, wy, '[' + crystals + ']', light, glass)
        door_x = x + 15
        write(door_x, roof + 1, '._', SCARLET)
        write(door_x, roof + 2, '|:', SCARLET)
        write(door_x, roof + 3, '|.', SCARLET)

    beam = 1 - .89 * ease(5.65, 6.25, phase) + .89 * ease(9.35, 9.95, phase)
    for row, art in enumerate(engine):
        for col, glyph in enumerate(art):
            if glyph != ' ' or (0 < row < 4 and 0 < col < len(art) - 1):
                color = blend((92, 65, 82), (169, 110, 116), .36 if row < 4 else .12)
                if row == 2 and 1 <= col <= 3:
                    color = blend(color, GOLD, beam * .72)
                put(nose + col, roof + 1 + row, glyph, color, (33, 19, 29))
    put(nose + light_x, roof + 4, '*', blend(SKY, GOLD, beam), (64, 45, 42))
    for i in range(1, 11):
        if i % 3 != 0:
            put(nose + light_x + i, roof + 4 + i // 7, '-' if i < 6 else '.',
                blend(SKY, GOLD, beam * .57 / (1 + i * .27)))

    cloaks = (
        ('  .-.  ', ' /   \\ ', ' | . | ', '/|   |\\', ' | . | ', "/  '  \\", ' / / \\ '),
        (' .-. ', '/   \\', '| . |', '/   \\', ' / \\ '),
        (' . ', '/ \\', '|.|', '/ \\'),
    )
    for i in (2, 1, 0):
        start = 4.65 + i * .45
        finish = 7.65 + i * .41
        if not start < phase < finish:
            continue
        p = (phase - start) / (finish - start)
        fade = ease(0, .23, p) * (1 - ease(.76, 1, p))
        if fade < .16:
            continue
        target = origin + carriage_width * (i % cars) + 15
        x = target + (1 - p) * ((17, -16, 20)[i]) + math.sin(p * 7 + i) * 2.0
        y = roof + 1 - (1 - p) * min(roof - 1, (4, 6, 5)[i])
        for row, art in enumerate(cloaks[i]):
            core = art.strip()
            margin = len(art) - len(art.lstrip())
            for col, glyph in enumerate(core, margin):
                px, py = int(x + col - len(art) // 2), int(y + row)
                if 0 <= px < width and 0 <= py < height:
                    bg = blend(grid[py][px][2], HOOD, fade)
                    color = blend(bg, (123, 155, 174) if row < 2 else (69, 93, 117), fade * .83)
                    put(px, py, glyph, color, bg)

    caption = 'HOGWARTS EXPRESS'
    write((width - len(caption)) // 2, 0, caption, (139, 158, 183), NIGHT)

    output = []
    last_fg = last_bg = None
    for y, row in enumerate(grid):
        output.append(f'\x1b[{y + 1};1H')
        limit = width - 1 if y == height - 1 else width
        for glyph, fg, bg in row[:limit]:
            codes = []
            if glyph != ' ' and fg != last_fg:
                codes.append(f'38;2;{fg[0]};{fg[1]};{fg[2]}')
                last_fg = fg
            if bg != last_bg:
                codes.append(f'48;2;{bg[0]};{bg[1]};{bg[2]}')
                last_bg = bg
            if codes:
                output.append(f'\x1b[{";".join(codes)}m')
            output.append(glyph)
    return ''.join(output)


def stop(_signum, _frame):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=float, default=45)
    args = parser.parse_args()
    if not math.isfinite(args.seconds) or args.seconds < 0:
        parser.error('--seconds must be finite and nonnegative')
    rng = random.Random(5402)
    stars = [(rng.random(), rng.random(), rng.random()) for _ in range(580)]
    signal.signal(signal.SIGTERM, stop)
    stream = sys.stdout
    start = time.monotonic()
    end = start + args.seconds
    tick = start
    try:
        stream.write('\x1b[?1049h\x1b[?25l\x1b[?7l')
        while (now := time.monotonic()) < end:
            try:
                width, height = os.get_terminal_size(stream.fileno())
            except OSError:
                width, height = shutil.get_terminal_size((80, 24))
            stream.write(draw(width, height, now - start, stars))
            stream.flush()
            tick = max(tick + 1 / 15, time.monotonic())
            time.sleep(max(0, min(tick, end) - time.monotonic()))
    except KeyboardInterrupt:
        pass
    finally:
        stream.write('\x1b[0m\x1b[?7h\x1b[?25h\x1b[?1049l')
        stream.flush()


if __name__ == '__main__':
    main()
