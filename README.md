# UHS Street

An original 5-on-5 arcade street football game that runs in the browser. Play on a painted asphalt lot between brick walls, call plays, juke defenders and go on fire.

## Play it

Open `index.html` in a browser. There's no build step and nothing to install.

If you want to use face photos (see below), some browsers block local images when you open the file directly. In that case, serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Controls

| Key | What it does |
| --- | --- |
| Arrows / WASD | Move |
| Shift | Sprint |
| 1 / 2 / 3 (or J / K / L) | Throw to receiver 1, 2 or 3 |
| Space | Hike · juke when you have the ball · dive tackle on defense · mash to shed a block |
| Q | Switch to the defender closest to the ball |
| X | Go on fire when your hype meter is full |
| P / Esc | Pause |
| T (title screen) | Swap which team you control |

## Rules

- 5 on 5, everyone plays both ways. No kicks.
- 4 downs to gain 20 yards. A touchdown is 7 points; tackling the ball carrier in their own end zone is a safety (2 points).
- 5:00 running clock (it only runs during plays). If the score is tied when time runs out, the next score wins.
- Big plays, jukes, broken tackles, sacks and picks fill your **hype** meter. When it's full, press X to go **on fire** for 3 plays: your players get faster, harder to tackle, and tackle harder.

## Put yourself and your friends in

Edit `roster.js`. Each team has a name, colors and 5 players with a name, number, ratings (speed, hands, arm, tackle, power), skin and hair color.

To use real faces, drop square photos into a `photos/` folder and set `photo: "photos/yourname.png"` on that player.

## Files

- `index.html`: the page
- `roster.js`: teams and players (edit this one)
- `game.js`: the game engine, AI, playbook and drawing
