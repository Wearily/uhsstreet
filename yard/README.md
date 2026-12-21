# UHS Street • The Yard

An original five-on-five rooftop football game for one keyboard player against the CPU. The first team to 21 wins. A touchdown earns seven points, a safety earns two, and four downs give you ten yards to earn a new set. Interceptions end the play at the catch spot. Each play has a 16-second limit.

## Play

Serve this folder with `python3 -m http.server 8090 --bind 127.0.0.1` and open [the game](http://127.0.0.1:8090/) in a desktop WebGL 2 browser. The bundled index.html contains the game, roster, fonts and graphics. It needs no external downloads. The repository's original front page and other games remain separate.

Choose **Lineups** to inspect a player. Select a second slot to swap, including across teams or with the bench. The first slot takes snaps, slots 1–3 run routes and the last slot blocks. Positions from the sheet are advisory. Changes last until you reload.

| Key | Action |
| --- | --- |
| 1 / 2 / 3 | Choose a play before the snap, then pass to that receiver before crossing the blue line |
| Space | Snap, juke, cut off a side wall, dive on defense or skip a result |
| WASD / arrows | Move relative to the camera. Use W to run upfield or close on the opposing offense |
| Shift | Sprint while stamina lasts |
| Q | Lower your shoulder |
| E | Switch to a nearby defender |
| F | Spend full heat for two seconds of overdrive |
| Esc | Pause or resume |

The lime ring marks your player. The yellow line marks the next first down. Steer into the carrier to attempt a tackle. Completions, broken tackles and stops earn heat.

## Development

Use Node 22.12+ and npm. Run `npm ci`, `npm test`, and `npm run build` from this folder. The build regenerates index.html from template.html and the modules. Run `npm start` to rebuild and serve.

- **players.json** holds all 15 rows from the ratings sheet. The order determines jersey numbers. Keep this file and the bundle private unless you intend to publish the roster and measurements.
- **art.js** builds the venue and jointed athletes. Height scales the rig. Weight relative to height changes width and depth. Faces, skin tones, hair and accessories are generic placeholders assigned by roster index. The separate head group in athlete() is the attachment point for custom portraits or meshes.
- **match.js** advances gameplay at 90 steps per second. The field uses yards, with goal lines at 0 and 40. Ratings drive acceleration, speed, route cuts, throwing, hands, coverage, stamina, blocks and tackle rolls. Contact uses simplified momentum and probabilistic outcomes.
- **main.js** manages the camera, controls, pose updates and interface. **match.test.js** exercises the simulation without a browser.
