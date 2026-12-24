// Records the four screenshot scenes (?scene=1..4) by executing the game's
// own render code against a recording canvas stub. Output: JSON draw lists
// in tools/shots-ops/, rasterized by tools/rasterize.py. See SHOTS.md —
// final entry screenshots are captured in a real browser.
import { mkdirSync, writeFileSync } from 'node:fs';
import { generateWorld } from '../game/src/world.js';
import { createState, applyScene } from '../game/src/state.js';
import { render } from '../game/src/render.js';
import { RecordingContext } from './recording-context.mjs';

const outDir = new URL('./shots-ops/', import.meta.url);
mkdirSync(outDir, { recursive: true });
for (let scene = 1; scene <= 4; scene++) {
  const world = generateWorld();
  const state = applyScene(createState(world), scene);
  const ctx = new RecordingContext(1280, 720);
  render(ctx, state, 1280, 720);
  writeFileSync(new URL(`scene${scene}.json`, outDir), JSON.stringify({ width: 1280, height: 720, ops: ctx.ops }));
  console.log(`scene ${scene}: ${ctx.ops.length} draw ops`);
}
