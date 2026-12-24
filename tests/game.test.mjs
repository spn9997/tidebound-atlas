// Tidebound Atlas tests: world determinism, crossability on foot and by
// boat, movement/collision, vehicles, the quest chain, collectibles,
// screenshot scenes and a headless render smoke test.
// Run: node tests/game.test.mjs
import assert from 'node:assert/strict';
import { generateWorld, worldHash, canStand, routeTo, landmarkById, TILE, WORLD_W, isWaterBiome } from '../game/src/world.js';
import { createState, update, interact, toggleVehicle, applyScene, objective, QUESTS } from '../game/src/state.js';
import { render } from '../game/src/render.js';
import { RecordingContext } from '../tools/recording-context.mjs';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.equal(a, b, msg); checks++; };

// --- World generation is deterministic and complete -------------------------
const world = generateWorld();
const again = generateWorld();
eq(worldHash(world), worldHash(again), 'same seed, same world');
ok(worldHash(generateWorld('another-seed')) !== worldHash(world), 'different seed, different world');
eq(world.landmarks.length, 8, 'eight named landmarks');
eq(new Set(world.landmarks.map((l) => l.name)).size, 8, 'landmark names are unique');
ok(world.stats.roads > 300, `roads cross the realm (${world.stats.roads} tiles)`);
ok(world.decor.length > 3000, `world is dressed (${world.decor.length} decor)`);
eq(world.shards.length, 12, 'twelve starshards');
for (const lm of world.landmarks) {
  ok(canStand(world, lm.x, lm.y, 'foot'), `${lm.name} plaza is walkable`);
}

// --- The world can be crossed on foot (roads) and by boat (lake) ------------
for (const id of ['pearlmarket', 'millbrook', 'emberpine', 'lantern', 'stonewatch', 'frostcap']) {
  const from = landmarkById(world, 'brinewick');
  const to = landmarkById(world, id);
  const route = routeTo(world, from.x, from.y, to.x, to.y, 'foot');
  ok(route.length > 3, `foot route brinewick -> ${id} exists (${route.length} points)`);
  for (const p of route) ok(canStand(world, p.x, p.y, 'foot'), `foot route tile walkable toward ${id}`);
}
{
  const isle = landmarkById(world, 'sunkenbell');
  const state = createState(world);
  const boat = state.vehicles.find((v) => v.kind === 'boat');
  ok(boat, 'a skiff exists');
  ok(canStand(world, boat.x, boat.y, 'boat'), 'skiff floats on water');
  for (const skiff of state.vehicles.filter((v) => v.kind === 'boat')) {
    const sail = routeTo(world, skiff.x, skiff.y, isle.x - TILE * 11, isle.y, 'boat');
    ok(sail.length > 2, `${skiff.id} can sail to Sunken Bell Isle (${sail.length} points)`);
    for (const p of sail.slice(0, -1)) {
      ok(isWaterBiome(world.biome[Math.floor(p.y / TILE) * WORLD_W + Math.floor(p.x / TILE)]), 'boat route stays on water');
    }
  }
}

// --- Movement and collision ---------------------------------------------------
{
  const state = createState(world);
  state.screen = 'play';
  const startX = state.player.x, startY = state.player.y;
  for (let i = 0; i < 90; i++) update(state, 1 / 60, { x: 1, y: 0 });
  ok(state.player.x > startX + 70, 'player walks east with input (until a house blocks the lane)');
  ok(Math.abs(state.player.y - startY) < 40, 'player does not drift sideways');
  ok(state.distanceTravelled > 70, 'distance is tracked');
  // Walking into the sea is blocked: teleport to a shore and push west.
  const brine = landmarkById(world, 'brinewick');
  state.player.x = brine.x - TILE * 8; state.player.y = brine.y;
  state.player.vx = 0; state.player.vy = 0;
  for (let i = 0; i < 240; i++) update(state, 1 / 60, { x: -1, y: 0 });
  ok(canStand(world, state.player.x, state.player.y, 'foot'), 'player never stands in water on foot');
  // Sprint drains stamina, resting restores it.
  state.player.x = brine.x; state.player.y = brine.y + TILE * 2; state.player.stamina = 1;
  for (let i = 0; i < 120; i++) update(state, 1 / 60, { x: 1, y: 0, sprint: true });
  ok(state.player.stamina < 0.75, 'sprinting drains stamina');
  const drained = state.player.stamina;
  for (let i = 0; i < 120; i++) update(state, 1 / 60, {});
  ok(state.player.stamina > drained, 'stamina regenerates');
}

// --- Vehicles: cart on land, skiff on water, enter/exit -----------------------
{
  const state = createState(world);
  state.screen = 'play';
  const cart = state.vehicles.find((v) => v.kind === 'cart');
  state.player.x = cart.x + 30; state.player.y = cart.y;
  ok(toggleVehicle(state), 'enter windcart');
  eq(state.player.mode, 'cart', 'mode is cart');
  const cx = state.player.x;
  for (let i = 0; i < 90; i++) update(state, 1 / 60, { x: 1, y: 0 });
  ok(state.player.x > cx + 90, 'windcart drives east until scenery blocks the lane');
  ok(toggleVehicle(state), 'exit windcart');
  eq(state.player.mode, 'foot', 'back on foot');

  const boat = state.vehicles.find((v) => v.kind === 'boat');
  // Stand on the shore nearest the skiff, then board.
  state.player.x = boat.x; state.player.y = boat.y;
  ok(toggleVehicle(state), 'enter skiff');
  eq(state.player.mode, 'boat', 'mode is boat');
  const bx = state.player.x, by = state.player.y;
  for (let i = 0; i < 60; i++) update(state, 1 / 60, { x: 0, y: -1 });
  ok(Math.hypot(state.player.x - bx, state.player.y - by) > 40, 'skiff sails');
  ok(canStand(world, state.player.x, state.player.y, 'boat'), 'skiff stays on water');
}

// --- Quest chain: pickup, delivery, rewards, completion -----------------------
{
  const state = createState(world);
  state.screen = 'play';
  eq(QUESTS.length, 8, 'eight delivery quests');
  let expectedCoins = state.coins;
  for (let q = 0; q < QUESTS.length; q++) {
    const quest = QUESTS[q];
    const from = landmarkById(world, quest.from);
    const to = landmarkById(world, quest.to);
    state.player.x = from.x; state.player.y = from.y + TILE;
    state.player.mode = 'foot'; state.player.vehicleId = null;
    eq(objective(state).phase, 'pickup', `quest ${q + 1} starts with pickup`);
    ok(interact(state), `quest ${q + 1} pickup interacts`);
    ok(state.carrying, `quest ${q + 1} parcel carried`);
    eq(objective(state).landmark.id, quest.to, `quest ${q + 1} objective is the destination`);
    ok(state.route.length > 1, `quest ${q + 1} route is plotted`);
    state.player.x = to.x; state.player.y = to.y + TILE;
    ok(interact(state), `quest ${q + 1} delivery interacts`);
    ok(!state.carrying, `quest ${q + 1} parcel delivered`);
    expectedCoins += quest.reward;
    eq(state.coins, expectedCoins, `quest ${q + 1} reward paid`);
  }
  eq(state.questIndex, 8, 'all quests complete');
  eq(state.deliveries, 8, 'eight deliveries');
  eq(objective(state), null, 'free roam after completion');
}

// --- Starshards and discoveries ----------------------------------------------
{
  const freshWorld = generateWorld();
  const state = createState(freshWorld);
  state.screen = 'play';
  const shard = freshWorld.shards[0];
  state.player.x = shard.x; state.player.y = shard.y;
  const coinsBefore = state.coins;
  update(state, 1 / 60, {});
  eq(state.shards, 1, 'starshard collected');
  eq(state.coins, coinsBefore + 25, 'starshard pays 25 coins');
  const lm = landmarkById(freshWorld, 'frostcap');
  state.player.x = lm.x; state.player.y = lm.y + TILE * 3;
  update(state, 1 / 60, {});
  ok(state.discovered.has('frostcap'), 'landmark discovery registers');
}

// --- Screenshot scenes + headless render --------------------------------------
for (let scene = 0; scene <= 4; scene++) {
  const state = applyScene(createState(generateWorld()), scene);
  const ctx = new RecordingContext(1280, 720);
  render(ctx, state, 1280, 720);
  ok(ctx.ops.length > 1500, `scene ${scene} renders richly (${ctx.ops.length} ops)`);
  const texts = ctx.ops.filter((o) => o.op === 'text').map((o) => o.text).join(' | ');
  if (scene === 0) ok(texts.includes('TIDEBOUND ATLAS'), 'title scene shows the game name');
  if (scene === 1) {
    ok(texts.includes('Seed Grain Sacks'), 'cover shows the task');
    ok(texts.includes('Pearlmarket Town'), 'cover names a landmark');
    ok(texts.includes('You · Courier'), 'cover shows the character');
  }
  if (scene === 2) {
    for (const name of ['Brinewick Village', 'Frostcap Shrine', 'Sunken Bell Isle', 'Lantern Lighthouse']) {
      ok(texts.includes(name), `map scene labels ${name}`);
    }
  }
  if (scene === 3) ok(texts.includes('Brass Bell Clapper'), 'boat scene shows the lake quest');
  if (scene === 4) ok(texts.includes('ATLAS COMPLETE'), 'finale scene shows completion');
}

console.log(`all ${checks} checks passed`);
