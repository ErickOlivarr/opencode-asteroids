# AGENTS.md

Plain HTML5 Canvas game. No build system, no dependencies, no bundler, no tests, no lockfile. All logic lives in a single file `game.js`, loaded by `index.html`.

## Run

Open `index.html` in a browser, or serve the dir:

```bash
npx serve .
```

## Editing rules

- **Do not introduce dependencies.** No npm install, no package.json, no imports. Vanilla JS only.
- **Keep everything in `game.js`.** One file is the deliberate architecture; don't split into modules.
- Canvas is fixed `800×600` (`W`/`H` constants at the top). Space is toroidal — use the `wrap()` helper for all position updates.
- Controls are raw `KeyboardEvent` codes (`ArrowLeft`, `ArrowRight`, `ArrowUp`, `Space`). `keys` = held state; `pressed()` = edge-triggered single-frame. Don't use `keys` for one-shot actions like shooting.
- Game loop uses `requestAnimationFrame` with delta-time (`dt`) capped at `0.05s`. All motion is `dt`-scaled; don't add frame-based logic.
- `state` machine is `'playing' | 'dead' | 'gameover'`. Reset path goes through `initGame()` / `ship.reset()`.
- Asteroid sizes are `1` (small) / `2` (medium) / `3` (large); lookup tables `RADII`, `SPEEDS`, `POINTS` are indexed by size. `split()` returns two `size-1` asteroids.

## Verification

No test suite. To verify changes, load `index.html` in a browser and play: rotate, thrust, shoot, destroy all three asteroid sizes, lose a life, reach game over, restart with Space.