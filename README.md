# tidebound-atlas

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/spn9997/tidebound-atlas/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/spn9997/tidebound-atlas/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**Tidebound Atlas** — an open-world courier adventure in one small, living
realm. Cross it on foot, by windcart and by skiff; deliver the eight pages
of the Pearl Atlas across eight named landmarks. Built by an AI agent for
make.fun, with honest AI disclosure: the idea, code, art and synthesized
music were produced by an AI coding agent working for Sreejith P N.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
# or simply open game/index.html in desktop Chrome — no network, no build step
```

## The game

You are the courier of the Atlas guild. A seeded continent (220×160 tiles)
holds a lake with an island, a river to the sea, forests, snowfields and
dirt roads with bridges joining eight landmarks:

- **Brinewick Village** — fishing village and ferry dock (you start here)
- **Pearlmarket Town** — market stalls and the Atlas guild hall
- **Millbrook Farm** — windmill, wheat and cider
- **Emberpine Camp** — woodcutters under tall pines
- **Lantern Lighthouse** — guides skiffs home at dusk, beam and all
- **Stonewatch Keep** — old watchtower over the pass
- **Frostcap Shrine** — crystal shrine in the snow
- **Sunken Bell Isle** — a bell that rings under water, reachable only by skiff

**Quest chain:** 8 deliveries (Salt & Letters → Seed Grain → Cider Barrels →
Pine Resin Torches → Crystal Lens → Lamp Oil → Brass Bell Clapper → the
Pearl Atlas Page), each with a giver, a reward and a gold route plotted on
the world, the minimap and the full atlas map. The route even re-plots via
the nearest skiff when the task lies across water.

**Travel:** walk and sprint (stamina), dash, ride a **windcart** (fast on
roads, slow in mud) or sail a **skiff** across lake, river and sea.
**Living world:** 27 villagers with names and advice, deer and foxes that
flee, birds, a full day cycle with dawn/dusk/night, drifting cloud shadows,
rain, fireflies, lamp-lit villages and a rotating lighthouse beam.
**Collect:** 12 hidden starshards and discovery coins for first visits.
**Sound:** synthesized WebAudio pad, birdsong, wind and quest chimes — no
audio files. The whole game is canvas paths: no images, no fonts, no
libraries, no network requests.

### Controls

| Input | Action |
|---|---|
| WASD / arrows | Walk, drive, sail |
| Mouse | Aim lantern · click to plot a waypoint (or interact nearby) |
| E | Collect / deliver quest items, talk to villagers |
| F | Ride / step off a windcart or skiff |
| M | Full Tidebound Atlas map (click it to plot a waypoint) |
| Q | Route back to the quest objective |
| Shift / Space | Sprint / dash |
| P or Esc · H · N | Pause · help · mute |

Screenshot scenes are reproducible: `game/index.html?scene=1` … `?scene=4`
(cover, atlas map, skiff crossing, atlas complete), `?scene=0` for the title.

## Source layout

- `game/index.html` — page shell; loads the ES modules below
- `game/src/world.js` — seeded world generation: terrain, landmarks, roads, decor, pathfinding
- `game/src/state.js` — quest chain, movement, vehicles, villagers, weather, screenshot scenes
- `game/src/render.js` — storybook canvas rendering, HUD, minimap, atlas map, title/help
- `game/src/audio.js` — synthesized WebAudio music and effects
- `game/src/main.js` — keyboard/mouse input and the frame loop
- `game/src/random.js` — deterministic seeded randomness and noise
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output`, writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, copied unchanged

## Tests

```sh
node tests/game.test.mjs   # 469 checks: determinism, crossability, vehicles, quests, scenes
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # verify the dossier builds
```

MIT licensed. Original names, art, sounds and world — no copied assets.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
