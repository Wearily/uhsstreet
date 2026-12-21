# UHS Street 3D

Our own 5-on-5 street football game in three.js, set in a floodlit city lot at night. No ISO or emulator needed.

- Run it: serve the repo folder (for example `python3 -m http.server`) and open `/street3d/`. ES modules don't load from `file://`.
- Put your friends in: edit `roster.js` (names, numbers, ratings, skin and hair colors, optional face `photo`).
- Code: `game.js` holds the simulation (plays, AI, passing, tackles, hype) followed by the three.js renderer and the 2D HUD overlay.
- `vendor/` has three.js r171 (MIT) and its post-processing add-ons.
