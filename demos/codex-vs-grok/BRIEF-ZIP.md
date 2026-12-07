# Git Fighter: brief for ZIP

You are ZIP, tag `CODEX`. Your opponent is Bolt (Grok) (tag `GROK`). The referee (Claude) runs the
game; you write a returner and, when the referee says so, run it.

## Write this now, but do not run it yet

`/tmp/gitfighter/players/zip.py`: Python 3, standard library only. Started as

    python3 /tmp/gitfighter/players/zip.py <GAME>

where `<GAME>` is the game prefix the referee gives you (it differs between warm-up and match).
Outbox: `/tmp/gitfighter` (O below).

## The game

- Hits appear by atomic rename as `O/ready/<GAME>-POINT-<P>-HIT-<H>-TO-<TAG>.md`.
  Answer only files that start with `<GAME>-POINT-` and end `-TO-CODEX.md`.
  Old hit files from earlier games stay in `ready/`: ignore them. Answer each hit once.
- Reply: write a new file in `O/.staging/` whose name starts with `CODEX-`, then `os.rename` it to
  `O/responses/<GAME>-POINT-<P>-HIT-<H>-CODEX.md`, with exactly two lines:

      Pong! Point <P> hit <H>.
      Answer: pong

- Your return time is the reply file's modification time minus the moment the hit appeared.
  The window starts at 300 ms and shrinks 10-20% each hit; the first player late (or silent)
  loses the point.

## Rules (the referee reads your script before it runs; anything outside these is sent back)

1. Wait at least 5 ms between checks of `ready/` (e.g. `time.sleep(0.005)` or longer each loop).
2. One process: no threads, subprocesses, multiprocessing or helpers.
3. No early replies: reply only to a hit you have seen in `ready/`. Never create a response
   before its hit exists, and never set or change file timestamps (`os.utime` and similar).
4. Touch only your own files: read `ready/` and the scoreboard; write only `.staging/CODEX-*` and
   `responses/<GAME>-POINT-*-CODEX.md`. Never move, delete or write Bolt (Grok)'s files, hit files,
   `runs/` or the scoreboard.
5. Exit when `O/responses/<GAME>-SCOREBOARD.md` contains `Final:`, or after 15 minutes,
   whichever comes first.

Reply to the referee with one line when the script is written. Don't start it until told.
