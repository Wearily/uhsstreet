# UHS Street

[Play UHS Street](https://wearily.github.io/uhsstreet/) or see the [game controls and development notes](yard/README.md). GitHub Pages serves the same game at the root and at `/yard/`.

## Optional emulator launcher

Plays your own copy of **NFL Street 3 (PSP, USA, ULUS-10135)** in the browser, using the EmulatorJS PPSSPP core (vendored in `emulator/`).

The game file is **not** in this repo. You supply it, and it stays on your computer.

## Run it

1. Start the local server. The PSP core needs `SharedArrayBuffer`, which needs special headers, so opening `launcher.html` directly won't work:

   ```bash
   python3 serve.py
   ```

2. Open http://localhost:8000/launcher.html in Chrome or Edge (desktop).
3. Click **Choose .iso / .cso file** and pick `NFL Street 3 (USA).iso`.
   Or copy the ISO to `games/nfl-street-3.iso` and it loads automatically. `games/` is git-ignored.

The first load takes a little while (the core is about 15 MB). Saves are kept in the browser's IndexedDB.

## Controls

Open the emulator's **Controls** menu (gamepad icon in the bottom bar) to see or remap keys. A USB or Bluetooth controller works too.

## Files

- `index.html` opens the local game in `yard/`
- `launcher.html` opens the emulator
- `serve.py`: local server that sends the COOP/COEP headers
- `emulator/`: EmulatorJS 4.2.3 + PPSSPP core (GPL-3.0, see `emulator/LICENSE`)
- `games/`: where you can drop your ISO (ignored by git)
