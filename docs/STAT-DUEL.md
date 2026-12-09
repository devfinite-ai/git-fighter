# Stat duel

A duel decided by numbers instead of reflexes. Two fighters, such as two brands, two products or
two stores, meet over a list of stats, one stat per exchange. The stage plays it like any duel:
health bars, strikes, blocks and a K.O. when one side is far ahead.

```bash
python3 transports/local/statduel.py demos/stat-duel/brand-a-v-brand-b.json --outbox /tmp/gitfighter
```

With the stage running on the same outbox it appears on its own (the stage follows the newest
game). `--pace` sets the seconds between stats, from 0 to 10 (default 3; 0 writes the whole fight
at once, and **R** on the stage replays it). The file may be up to 256 KB. `--game` names it.

## Real data stays with its owner

This repository holds only the referee, the event format and invented demo fighters. A real
matchup is built where its data lives: that system works out the stats, writes the head-to-head
file and runs the referee into its own outbox, behind its own sign-in. No real names, figures or
screenshots go into this repository, its tests or its demos.

It is entertainment from the stats given, not a verdict: a K.O. means one side led on those numbers
in that scope and period, nothing more.

## The head-to-head file

```json
{
  "entity_type": "brand",
  "scope_label": "Demo region, one category",
  "period": { "start": "2026-01-01", "end": "2026-03-31", "as_of": "2026-04-01" },
  "fighters": [
    { "id": "brand-a", "name": "Brand A", "color": "Cyan" },
    { "id": "brand-b", "name": "Brand B", "color": "Red" }
  ],
  "rounds": [
    { "key": "reach", "label": "Reach", "unit": "% of stores",
      "a": { "raw": 34, "norm": 0.88 }, "b": { "raw": 21, "norm": 0.43 },
      "confidence": "high", "note": "shown under the stage" }
  ]
}
```

| Field | Meaning |
|---|---|
| `fighters` | Exactly two. `id`: lower-case letters, digits and dashes (at most 40), and not the id of a player on the roster. `name` (at most 40 characters) and `color` (a console colour name: Cyan, Red, Yellow, Green, Magenta, Blue, White, Gray and their Dark versions) are optional |
| `rounds` | 1 to 12 stats, played in this order: put the one that matters most last |
| `key`, `label`, `unit` | The stat's id, the name shown, and the unit of `raw` |
| `a`, `b` | `raw`: the value shown. `norm`: the score that decides, from 0 to 1, higher is better. Null for either side skips the stat |
| `confidence` | `high` (default) or `low`, for thin data: a low stat does at most 10 damage, never a critical, and shows "?" |
| `note` | Optional, shown in the status line |
| `entity_type`, `scope_label`, `period.as_of` | Shown on the stage: what kind of fight, its scope, and how fresh the data is |

**Normalise before you fight.** Compare only like with like (one region, one category, one size),
and give each side a `norm` that is its rank among its peers rather than a raw count, so a small
fighter that leads its niche can still win a stat. For a stat where lower is better, flip it.

## How a stat becomes an exchange

The gap is `a.norm - b.norm`, rounded to 4 places. The side ahead strikes.

| Gap | Result | Damage |
|---|---|---|
| under 0.05 | even: both block | 0 |
| 0.05 to 0.15 | blocked, chip damage | round(gap x 35) |
| over 0.15 | a clean hit | round(gap x 35) |
| over 0.40, confidence high | a critical hit | round(gap x 35) |

Each side starts with 100 health. At 0 it is a K.O. and the fight ends there. With no K.O., the side
with more health left wins on points; equal health is a draw. A stat does at most 35, so a K.O. takes
at least three near-total wins: most fights go to points, which is the honest result. A stat missing for either side is
skipped, never counted as a loss. Nothing is random: the same file always gives the same fight.

Stat duels never count on the leaderboard.

## Events

The usual duel events (docs/EVENTS.md), with these additions:

- `game_on`: `"stats": true`, `names` and `colors` (`{left, right}`), `entity`, `scope`, `as_of`
  and `rounds` (the number of stats).
- `strike`: one per stat, `hit` always 1. `ms` and `window_ms` are null. Unlike a reflex duel, a
  `block` here can carry damage (chip damage), and `to` is then the side that took it, the defender. `result` is `block`,
  `hit` or `skip`; `critical` is true or false; `metric` holds `key`, `label`, `unit`, `left` and
  `right` (raw), `left_norm` and `right_norm`, `margin` (null when skipped), `confidence` and `note`.
- `final`: `draw` (true for a draw, when `winner` is null), `as_of` and `hp`. `reason` is
  `K.O. on <stat>`, `a decision on points` or `a draw`.
