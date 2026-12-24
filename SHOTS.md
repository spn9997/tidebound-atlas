# Screenshots — capture instructions

The four images in `screenshots/` are **draft renders** produced headlessly
by executing the game's own rendering code (`tools/record-shots.mjs` records
the canvas draw calls for each `?scene=` setup; `tools/rasterize.py` draws
them with PIL), because the build machine had no Chrome binary.

**Before submitting, re-capture them in a real desktop browser** — the
competition requires real renders of the game in a browser, unedited.
The scenes are frozen and deterministic, so the browser shots will match
these drafts closely (fonts will be the browser's Georgia/system-ui).

## Exact capture steps

1. Serve the game: `node serve.ts` (http://localhost:8080).
2. In desktop Chrome, set the window so the canvas is exactly 1280×720
   (e.g. DevTools device toolbar, 1280×720, device pixel ratio 1), or
   screenshot the canvas element itself.
3. For each row below, open the URL, wait a second, capture the canvas,
   and save over the draft file with the same name. Do not edit, crop
   borders in, or composite anything.

| File (first = cover) | URL | Shows |
|---|---|---|
| `screenshots/1-pearlmarket-route.jpg` | `http://localhost:8080/?scene=1` | Pearlmarket Town, courier carrying Seed Grain, gold route, windcart + skiff, minimap, quest card |
| `screenshots/2-atlas-map.jpg` | `http://localhost:8080/?scene=2` | Full Tidebound Atlas map: 8 labelled landmarks, roads, route, legend |
| `screenshots/3-skiff-to-sunken-bell.jpg` | `http://localhost:8080/?scene=3` | Sailing the skiff across the lake to Sunken Bell Isle at golden hour |
| `screenshots/4-atlas-complete.jpg` | `http://localhost:8080/?scene=4` | Atlas Complete celebration in Brinewick Village at dusk |

Limits to respect: 3–4 images, PNG or JPEG, each ≤ 256 KiB, long side
≤ 1280 px, short side ≥ 480 px. 1280×720 JPEG (quality ~85–90) fits.

## Regenerating the drafts (optional)

```sh
node tools/record-shots.mjs
python3 tools/rasterize.py tools/shots-ops/scene1.json screenshots/1-pearlmarket-route.jpg
python3 tools/rasterize.py tools/shots-ops/scene2.json screenshots/2-atlas-map.jpg
python3 tools/rasterize.py tools/shots-ops/scene3.json screenshots/3-skiff-to-sunken-bell.jpg
python3 tools/rasterize.py tools/shots-ops/scene4.json screenshots/4-atlas-complete.jpg
```
