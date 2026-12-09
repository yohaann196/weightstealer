# The Thief of Weight

A 2.5D physics puzzle-platformer. The great conglomerates are harvesting the
world's gravity for power, and the world is coming loose. You are Wren, a thief
with the Tare: a device that steals weight from things and gives it to others.

Make yourself light enough to ride an updraft. Make a feather heavy enough to
break stone. Pin a warden to the floor. Balance enormous scales. Carry a
mountain's heart in a pebble, and feed it to the machine that is eating the world.

## Play

Open `index.html` (or the GitHub Pages site) in a modern browser. The game is
bundled in `dist/`; music streams from `audio/music/`.

| Action | Keyboard / mouse | Gamepad |
| --- | --- | --- |
| Move | A / D or arrow keys | Left stick |
| Jump | Space, W or Up | A |
| Steal weight (siphon) | Left mouse, J or Z | Right trigger |
| Give weight (infuse) | Right mouse, K or X | Left trigger |
| Lighten yourself (into the Tare) | Q | LB |
| Make yourself heavier (from the Tare) | E | RB |
| Aim the Tare | Mouse (or nearest target) | Right stick |
| Swim in weightless fields | W A S D | Left stick |
| Hint (a nudge, then the full solution) | H | — |
| Restart level / Menu | R / Esc | Back / Start |

Your own weight changes how you move: light thieves jump high and drift, heavy
ones barely jump but hold their ground and break things. The Tare stores
stolen weight without it weighing on you.

The game explains itself as you go: each level shows its goal at the top
right, a **field guide** card opens the first time you meet each new idea (and
stays in the pause menu), doors say what opens them, and when something won't
work — a crate too heavy to push, an updraft you're too heavy for — it tells
you why. The pause menu also has **Story so far**.

## Content

Five chapters, 20 levels, plus a hidden plumb bob in every level:

1. **Lowfall** – stealing, giving, plates, fragile floors, the first warden.
2. **Ashgrave Quarry** – feathers that break stone, counterweight lifts, boulders.
3. **The Mills of Meridian** – balance beams, leech drones, heft cannons.
4. **The Unmoored Heights** – inverted, weightless and pulsing gravity; the Mountain's Heart.
5. **The Extraction Spire** – intake vents, the Chairman's scale, and the Great Extractor.

Each chapter opens with an in-engine cutscene, and the game ends with an
epilogue. The cutscenes are staged with the real simulation: the sets are built
from level maps, Wren is driven by scripted input, and Tamsin and Chairman Kell
appear as puppets (`src/cutscene/`, scripts in `src/data/cutscenes.js`). Hold
any key to skip one; replay them from the Chapters screen.

Progress, plumb bobs and settings save in the browser.

## Development

```bash
npm install
npm run build   # dist/game.js and the single-file dist/thief-of-weight.html
npm test        # a headless bot completes every level with the real simulation
```

Other checks: `node tests/mechanics.mjs`, `node tests/smoke.mjs`, `node tests/cutscenes.mjs`, and the
browser scripts in `tests/*.cjs` (screenshots, menu and boss-flow runs).
`node tests/guide-order.mjs` lists when each field-guide card first appears, `node tests/guide-flow.cjs` checks the new-player experience in a browser,
`node tests/jitter.mjs all 8` replays every solution with randomised timing to catch fragile puzzles, and
`node tests/rig-gallery/run.cjs out.png cells.json` renders character poses side by side.

Built with three.js (rendering), planck.js (physics) and esbuild. Music by
Kevin MacLeod (CC BY 4.0) and CC0 sound effects from Kenney and OpenGameArt; see
CREDITS.md. Textures are generated procedurally.
