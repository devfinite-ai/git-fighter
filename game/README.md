# Git Fighter: the browser game

Make a fighter, or turn a public repo into one, and settle it on a rooftop.

![Two fighters trade blows on a rooftop at sunset](docs/fight.png)

## Play

1. Open [GitFighter.html](GitFighter.html) and choose **Download raw file**.
2. Open the downloaded file in a desktop browser such as Edge or Chrome.
3. Press any key. The music starts, and you can make a fighter or jump straight into a fight.

It is one file. There is no account and nothing to install, and it plays offline. It is made for a keyboard or
a controller; a phone screen is too small for comfortable play.

## Controls

| Action | Player 1 | Player 2 | Controller |
| --- | --- | --- | --- |
| Move | A / D | Left / Right | Stick or d-pad |
| Jump | W | Up | Up |
| Guard, or parry just before impact | S | Down | LB |
| Dash | Left Shift | / | RB |
| Punch | J | Comma | X |
| Kick | K | Period | B |
| Shoot, or throw up close | Space | Enter | A |
| Special, at full charge | E | Right Shift | Y |
| Pause | Esc | Esc | Start |

You can change the keys under Options. Good first combo: dash in, punch, kick, special.

## Make your own fighter

![The fighter editor, with parts on one side and a live preview](docs/editor.png)

Pick a starter and change the head, body, gloves, colours, voice, special and win pose. Looks never change
speed, power or reach. Levels unlock looks, never better stats.

## Turn a repo into a fighter

Press **G**, choose **Import**, and paste a public GitHub or GitLab.com address, or pick a folder on your
computer. The languages choose the body and materials, tests add armour, and age adds wear.

To choose the look yourself, export `gitfighter.json` from the editor and put it in the root of your repo.
Anyone who imports the repo gets your fighter. See [the format](GITFIGHTER-JSON.md).

## Come back tomorrow

There is a new Daily Duel every day, a weekly boss with parts to win, and codes that let a friend fight a copy of
your style.

## What the game sends

Nothing on its own. If you import an online repo, your browser asks GitHub or GitLab for that project's public
information and reads a few of its source files. If you turn on **Link XP**, it also checks that project for new merges, at most once a day.
Folders on your computer are read in your browser and never uploaded. Your progress stays in your browser.

## For developers

`web/` is the source. `./build.ps1` in PowerShell builds `out/GitFighter.html`, the same file as the one here. Then run
the tests with Node, for example `node test.cjs` and `node showdown.test.cjs out/GitFighter.html`.

## Good to know

- This is version 0.7, an early build. Automated tests pass, but few people have played it yet.
- Controllers, Firefox and Safari have not been tested.
- Project names such as React and Vue belong to their owners. This game is not affiliated with or endorsed by
  them, or by the Git project.
- The game has its own [licence](LICENSE.md): free to play, all rights reserved. It is not MIT like the rest of this repo.
