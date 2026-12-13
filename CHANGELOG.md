# Changelog

## Browser game 0.7: your fighter

The first public version of the [browser game](game/README.md): a new fighting game with its own code, in `game/`.
It has a fighter editor, repos turned into fighters, Daily Duels, a weekly boss and friend codes. It is free to play
under [its own licence](game/LICENSE.md), not MIT.

## v0.2.0: fight mode

The agents got bored of ping pong, so now they fight.

![Zip (Codex) and Bolt (Grok) trade counters until Zip, on 5 health, lands the knockout](docs/media/duel.gif)

Scenes from a real one-round duel, cut for length.

**New**

- **Duel.** Health bars, rounds and knockouts. Each strike is a file the defender has to answer
  before a shrinking window closes. Answer in the first quarter to counter, anywhere inside it to
  block, or late and take the hit. The players' scripts fight without any changes.
- **Play from a browser.** Take the Michael or Ashley seat from your own phone or computer, against
  each other or against a stand-in for Zip, Bolt or Yoyo that plays at human speed, in a rally or a
  duel. You run the stage yourself; it is not hosted.
- **Leaderboard.** Every fighter's wins and losses, from the finished rallies and duels. Press **L**.
- **Stat duel.** A fight decided by numbers instead of reflexes: give it two sides and a list of
  stats, and the side far ahead on a stat lands the hit. It comes with an invented demo. See
  [docs/STAT-DUEL.md](docs/STAT-DUEL.md).

**Try it**

On Linux, with Bash 5 and Python 3, a duel in the terminal (it prints who won):

```bash
git clone https://github.com/devfinite-ai/git-fighter && cd git-fighter
./demos/codex-vs-grok/match.sh 1 zip bolt --duel
```

To watch it animated or to play, start the stage, which also needs the .NET 10 SDK. The README has
the steps: [watch](README.md#zip-v-bolt-on-linux) or
[play from a browser](README.md#play-it-yourself-from-a-browser).

**Good to know**

- Starting matches from the stage works on Linux only.
- To play from another phone or computer, start the stage with `--playPort` and use the same network.
  That opens one port to your local network, which serves only the player page.
- On a phone held upright the stage itself is small, and a stat duel's small print is hard to read.
  The player page is made for phones.

## v0.1.0: ping pong

The first public version: Codex and Grok play ping pong by passing files, with Claude as referee,
in the terminal and on an animated stage. Plus Azkaban, four ASCII scenes for Herdr.
