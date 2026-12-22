# UHS Street • Paul Goode Field E

An original five-on-five street football game for one keyboard player against the CPU. The first team to 21 wins. **Our ruleset** starts each team at its own zero after a touchdown or a turnover on downs. Each possession has four downs to score seven points, with no first downs or safeties. A sack behind zero is spotted at zero. Select Classic rules on the menu for ten-yard first downs, unrestricted scrambles and two-point safeties. Interceptions end the play at the catch spot. Each play has a 16-second limit.

The new field is a stylized interpretation of the west side field in San Francisco’s Presidio. It uses a 60 × 34 yard playing area and two five-yard end zones. These are gameplay dimensions. The bleachers, barriers, paint and branding are artistic choices.

## Play

Serve this folder with `python3 -m http.server 8090 --bind 127.0.0.1` and open [the game](http://127.0.0.1:8090/) in a desktop WebGL 2 browser. The bundled index.html contains the game, roster, fonts and graphics. It needs no external downloads. GitHub Pages also serves this bundle at the site root. The original launcher remains available at `launcher.html`.

On the title screen, use Up and Down to choose a mode, Left and Right to preview players, and Enter to select. Choose **Lineups** to inspect a player. Use Jersey or Face to inspect both sides. Select a second slot to swap, including across teams or with the bench. Each team fields a QB, two WRs (keys 1 and 2), an RB (3) and a center (4). The RB runs routes on pass plays and takes designed runs. Positions from the sheet are advisory. Changes last until you reload.

| Key | Action |
| --- | --- |
| 1 / 2 / 3 | Choose a play before the snap, then pass to that receiver before crossing the blue line |
| H | Before a pass play, open hot routes. Tap 1–4 to cycle Go, Slant, Out, Post, Drag or Comeback, then back to the original route or center block. Press H to close or Space to snap. |
| 4 | Toggle center block or route before the snap. Throw to the released center during play |
| Shift + receiver or tap V then receiver | Lob over underneath coverage. A normal press throws a faster pass |
| Space during a pass | Tap once as the ring turns gold for extra catch reach or a defensive swat. Early taps leave the automatic catch active. |
| P | Cycle three passing pages. Use 1, 2 or 3 to select a concept |
| R | Cycle Dive, Counter, Sweep and Pitch for the RB. L selects Pitch directly. Snapping spends the one designed run per drive. The back follows the lane to the line until you steer. Throw with 1 or 2 before crossing the line, or run |
| B | Send the defensive lineman during a play. A blitz or a defender crossing the line frees the QB to scramble without using the designed run |
| Space | Snap, juke, cut off a side wall, dive on defense or skip a result |
| WASD / arrows | Move relative to the camera. Use W to run upfield or close on the opposing offense |
| Shift | Sprint while stamina lasts |
| Q | Lower your shoulder |
| E | Switch to a nearby defender |
| C | Switch between Auto (default) and Wide. Auto follows throws into the catch, tightens on runs and holds the same angle through tackles. |
| Esc | Pause or resume |

The gold ring marks your player. The yellow line marks the next first down in Classic only. Steer into the carrier to attempt a tackle. On defense, aim with movement keys before pressing Space. Running into a dive adds range. A missed dive leaves you recovering.

Skills use five gold stars. A cyan sixth star is a bonus above the normal maximum. Overall, offense and defense keep the original decimal ratings, including values above five.

## Development

Use Node 22.12+ and npm. Run `npm ci`, `npm test`, and `npm run build` from this folder. The build regenerates index.html from template.html and the modules. Run `npm start` to rebuild and serve.

- **players.json** holds all 15 rows from the ratings sheet. The order determines jersey numbers. Keep this file and the bundle private unless you intend to publish the roster and measurements.
- **west.js** uses [licensed texture scans](textures/README.md) for the turf, banners and sky, and places the playable turf on a westward extension of the shared Paul Goode scene. The main pitch remains alongside it.
- **art.js** and **jersey.js** dress the animated athlete from the repository’s [CC0 Quaternius asset](../street3d/assets/CREDITS.txt). Height scales the rig. Weight relative to height changes width and depth. **portraits.js** maps each roster name to a generated portrait, landmarks, sculpt proportions, complexion and haircut. **face.js** projects the three texture sheets onto the head mesh before animation. **hair.js** shapes the hair around the scalp. The sheets are AI-generated interpretations based on supplied references.
- **match.js** advances gameplay at 90 steps per second. The field uses yards, with goal lines at 0 and 60. Ratings drive acceleration, speed, route cuts, throwing, hands, coverage, stamina, blocks and tackle strength. Height scales pass release, catch radius, tackle reach and leverage. Weight changes acceleration, cutting, blocking and post-contact velocity. Breaks depend on momentum, leverage, the angle of approach, player ratings and moves.
- **camera.js** handles tracking and contact shots. **main.js** manages the game loop, controls, pose updates and interface. **match.test.js** exercises the simulation without a browser.

On defense, **4** switches the defensive lineman between the line and a five-yard cushion before the snap. **B** calls a live blitz from either depth. An exposed CPU quarterback can throw early under pressure.

The generic head in **head.json** was cropped and rescaled from the [MakeHuman base](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/3dobjs) with an equal blend of the three young male [macrodetails targets](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/targets/macrodetails). The source assets were released under CC0 by the MakeHuman contributors including Data Collection AB, Joel Palmius, Jonas Hauquier and Manuel Bastioni. This base is deformed per player.

Receivers keep working after their initial routes. They look for space between defenders, come back toward a scrambling passer and clear lanes for one another. The safety shades repeated targets. On a throw, defenders need time to read the ball and enough speed to close the distance. A receiver can shield the ball from a trailing defender.

**tackle.js** simulates hips, shoulders and feet under gravity, grip constraints, body contact and turf friction. Forward progress uses the furthest hip position until the hips or shoulders go down, capped at 0.8 seconds. **motion.js** uses inverse kinematics to align the animated limbs with those positions. Up to two approaching defenders can join the primary tackler. The group shares momentum based on each player's weight and velocity.

**quarterback.js** selects CPU concepts based on the yards needed and downs remaining. The QB evaluates projected separation, yards after the catch and coverage at the catch point. Fourth-down routes stretch to the marker, with an earlier throw under pressure.

In the open field, CPU runners compare paths against defenders' projected movement and the sideline. They can spend stamina to juke or lower a shoulder. A missed diving tackle leaves the defender recovering for 0.32 seconds. Switch to a teammate with E to keep pursuing.
