// Tidebound Atlas game state and rules: the courier quest chain across eight
// landmarks, foot / windcart / skiff travel, villagers, creatures, weather,
// day cycle, discoveries and collectible starshards. Pure logic, no DOM.

import { TILE, WORLD_W, canStand, collides, landmarkById, routeTo, tileAtPx, isWaterBiome } from './world.js';
import { makeRng, clamp, dist } from './random.js';

export const QUESTS = [
  { from: 'brinewick', to: 'pearlmarket', item: 'Salt & Letters', giver: 'Mara the ferrymaster', reward: 40, line: 'Take these letters east to Pearlmarket. Follow the gold route!' },
  { from: 'pearlmarket', to: 'millbrook', item: 'Seed Grain Sacks', giver: 'Guildmaster Odo', reward: 55, line: 'Millbrook needs seed grain before the rains. Mind the forest road.' },
  { from: 'millbrook', to: 'emberpine', item: 'Cider Barrels', giver: 'Miller Fen', reward: 60, line: 'Cider for the Emberpine woodcutters. The cart rolls faster on roads.' },
  { from: 'emberpine', to: 'frostcap', item: 'Pine Resin Torches', giver: 'Foreman Brann', reward: 80, line: 'Torches for the Frostcap Shrine. Dress warm, courier.' },
  { from: 'frostcap', to: 'stonewatch', item: 'Crystal Lens', giver: 'Shrinekeeper Ysol', reward: 85, line: 'Carry the lens down to Stonewatch Keep. Do not drop it.' },
  { from: 'stonewatch', to: 'lantern', item: 'Lamp Oil', giver: 'Warden Hale', reward: 90, line: 'Lamp oil for the Lantern Lighthouse, before dusk if you can.' },
  { from: 'lantern', to: 'sunkenbell', item: 'Brass Bell Clapper', giver: 'Keeper Lumen', reward: 110, line: 'Sail the skiff across the lake to Sunken Bell Isle.' },
  { from: 'sunkenbell', to: 'brinewick', item: 'Pearl Atlas Page', giver: 'The Bell Keeper', reward: 150, line: 'The last page of the Pearl Atlas. Bring it home to Brinewick.' },
];

const VILLAGER_LINES = [
  'The gold route on your map always knows the road.',
  'Starshards fell all over the realm. Twelve, they say.',
  'A windcart flies on roads and crawls through mud.',
  'Press M for the full atlas. It never lies.',
  'Skiffs only float on water. Obvious, yet people try.',
  'Frostcap at dusk is the prettiest sight in the realm.',
  'New landmark? The guild pays ten coins for a first visit.',
  'Rain makes the lake silver. Worth sailing in.',
];
const NAMES = ['Mara', 'Odo', 'Fen', 'Brann', 'Ysol', 'Hale', 'Lumen', 'Pip', 'Sella', 'Tomas', 'Ines', 'Rurik', 'Alba', 'Cato', 'Mina', 'Joren', 'Vesna', 'Hob', 'Lira', 'Sten'];
const COATS = ['#c94f4f', '#4f7dc9', '#53a05a', '#c9862f', '#8a5fb0', '#3fa8a0', '#d06a9a', '#7a8a3f'];

function nearestWater(world, lm, maxTiles = 18) {
  let best = null;
  for (let ty = lm.ty - maxTiles; ty <= lm.ty + maxTiles; ty++) {
    for (let tx = lm.tx - maxTiles; tx <= lm.tx + maxTiles; tx++) {
      if (tx < 1 || ty < 1 || tx >= WORLD_W - 1 || ty >= 159) continue;
      if (!isWaterBiome(world.biome[ty * WORLD_W + tx])) continue;
      let landNeighbours = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isWaterBiome(world.biome[(ty + dy) * WORLD_W + tx + dx])) landNeighbours++;
      }
      const d = dist(tx, ty, lm.tx, lm.ty) + landNeighbours * 2.4;
      if (!best || d < best.d) best = { tx, ty, d };
    }
  }
  return best;
}

function placeVehicles(world) {
  const vehicles = [];
  for (const id of ['brinewick', 'pearlmarket', 'lantern']) {
    const lm = landmarkById(world, id);
    const water = nearestWater(world, lm);
    if (water) {
      vehicles.push({
        id: `skiff-${id}`, kind: 'boat', name: 'Skiff',
        x: (water.tx + 0.5) * TILE, y: (water.ty + 0.5) * TILE,
        angle: Math.atan2(lm.y - (water.ty + 0.5) * TILE, lm.x - (water.tx + 0.5) * TILE) + Math.PI,
        vx: 0, vy: 0, home: id,
      });
    }
  }
  for (const id of ['brinewick', 'pearlmarket', 'millbrook']) {
    const lm = landmarkById(world, id);
    // Park on the nearest clear road tile so the cart is never boxed in.
    let spot = { x: lm.x + TILE * 2.4, y: lm.y + TILE * 0.6 };
    let bestScore = Infinity;
    for (let ty = lm.ty - 9; ty <= lm.ty + 9; ty++) {
      for (let tx = lm.tx - 9; tx <= lm.tx + 9; tx++) {
        if (!world.road[ty * WORLD_W + tx]) continue;
        const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
        if (collides(world, x, y, 20)) continue;
        const score = Math.abs(dist(tx, ty, lm.tx, lm.ty) - 4);
        if (score < bestScore) { bestScore = score; spot = { x, y }; }
      }
    }
    vehicles.push({
      id: `cart-${id}`, kind: 'cart', name: 'Windcart',
      x: spot.x, y: spot.y, angle: 0, vx: 0, vy: 0, home: id,
    });
  }
  return vehicles;
}

function placePeople(world, rng) {
  const npcs = [];
  let n = 0;
  for (const lm of world.landmarks) {
    const count = { village: 5, town: 7, farm: 3, camp: 4, lighthouse: 2, keep: 3, shrine: 2, isle: 1 }[lm.kind];
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2, rad = (1 + rng() * 2.6) * TILE;
      npcs.push({
        id: n, name: NAMES[n % NAMES.length], coat: COATS[n % COATS.length],
        x: lm.x + Math.cos(ang) * rad, y: lm.y + Math.sin(ang) * rad * 0.8,
        homeX: lm.x, homeY: lm.y, landmark: lm.id,
        tx: lm.x, ty: lm.y, wait: rng() * 4, angle: rng() * Math.PI * 2, walkPhase: rng() * 9,
        line: VILLAGER_LINES[n % VILLAGER_LINES.length],
      });
      n++;
    }
  }
  const creatures = [];
  for (let i = 0; i < 26; i++) {
    const tx = 10 + Math.floor(rng() * (WORLD_W - 20)), ty = 10 + Math.floor(rng() * 140);
    const b = world.biome[ty * WORLD_W + tx];
    if (isWaterBiome(b)) continue;
    creatures.push({
      kind: i % 3 === 0 ? 'fox' : 'deer',
      x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, angle: rng() * Math.PI * 2,
      vx: 0, vy: 0, wander: rng() * 9,
    });
  }
  const birds = [];
  for (let i = 0; i < 14; i++) birds.push({ x: rng() * 1400, y: rng() * 800, phase: rng() * 9, speed: 26 + rng() * 22 });
  return { npcs, creatures, birds };
}

export function createState(world, seed = world.seed) {
  const rng = makeRng(`${seed}-state`);
  const start = landmarkById(world, 'brinewick');
  const { npcs, creatures, birds } = placePeople(world, rng);
  const state = {
    world, rng,
    screen: 'title', // title | play | map | pause | help
    frozen: false,
    time: 0, timeOfDay: 0.34, weather: 'clear', rain: 0,
    player: {
      x: start.x, y: start.y + TILE * 1.6, vx: 0, vy: 0, angle: -Math.PI / 2,
      mode: 'foot', vehicleId: null, stamina: 1, walkPhase: 0, dashCd: 0, radius: 12,
    },
    vehicles: placeVehicles(world),
    npcs, creatures, birds,
    questIndex: 0, carrying: false, coins: 25, shards: 0,
    discovered: new Set(['brinewick']),
    route: [], routeFrom: null, routeMode: 'quest', waypoint: null,
    banner: null, toast: null, prompt: null, events: [], particles: [],
    distanceTravelled: 0, deliveries: 0, startedAt: 0,
    camera: { x: start.x, y: start.y },
  };
  refreshRoute(state, true);
  return state;
}

export function currentQuest(state) {
  return state.questIndex < QUESTS.length ? QUESTS[state.questIndex] : null;
}

export function objective(state) {
  const q = currentQuest(state);
  if (!q) return null;
  const lm = landmarkById(state.world, state.carrying ? q.to : q.from);
  return { x: lm.x, y: lm.y, landmark: lm, quest: q, phase: state.carrying ? 'deliver' : 'pickup' };
}

export function refreshRoute(state, force = false) {
  const target = state.routeMode === 'waypoint' && state.waypoint
    ? state.waypoint
    : objective(state);
  if (!target) { state.route = []; return; }
  const p = state.player;
  if (!force && state.routeFrom && dist(p.x, p.y, state.routeFrom.x, state.routeFrom.y) < TILE * 5) return;
  state.route = routeTo(state.world, p.x, p.y, target.x, target.y, p.mode === 'boat' ? 'boat' : 'foot');
  if (state.route.length <= 1 && p.mode !== 'boat') {
    // Across water (Sunken Bell Isle): route on foot to the nearest skiff,
    // then sail to the water nearest the target, so the gold line never dies.
    const world = state.world;
    const approaches = [];
    for (let ty = Math.floor(target.y / TILE) - 16; ty <= Math.floor(target.y / TILE) + 16; ty++) {
      for (let tx = Math.floor(target.x / TILE) - 16; tx <= Math.floor(target.x / TILE) + 16; tx++) {
        if (tx < 1 || ty < 1 || tx >= WORLD_W - 1 || ty >= 159) continue;
        if (!isWaterBiome(world.biome[ty * WORLD_W + tx])) continue;
        const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
        approaches.push({ x, y, d: dist(x, y, target.x, target.y) });
      }
    }
    approaches.sort((a, b) => a.d - b.d);
    const boats = state.vehicles.filter((v) => v.kind === 'boat')
      .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y));
    outer: for (const boat of boats) {
      // Nearest water can be an isolated pond; try a spread of approaches.
      for (let i = 0; i < approaches.length; i += 7) {
        const approach = approaches[i];
        const sailing = routeTo(world, boat.x, boat.y, approach.x, approach.y, 'boat');
        if (sailing.length > 1) {
          const onFoot = routeTo(world, p.x, p.y, boat.x, boat.y, 'foot');
          state.route = [...(onFoot.length > 1 ? onFoot : []), ...sailing, { x: target.x, y: target.y }];
          break outer;
        }
      }
    }
  }
  state.routeFrom = { x: p.x, y: p.y };
}

function toast(state, text, seconds = 4) { state.toast = { text, until: state.time + seconds }; }
function banner(state, title, sub, seconds = 4.5) { state.banner = { title, sub, until: state.time + seconds }; }
export { toast, banner };

export function burst(state, x, y, color, count = 18, speed = 130) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * Math.PI * 2, v = speed * (0.3 + state.rng() * 0.9);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.7 + state.rng() * 0.7, age: 0, color, size: 2.5 + state.rng() * 3.5, gravity: 160,
    });
  }
}

function nearestVehicle(state, maxDist = 76) {
  let best = null;
  for (const v of state.vehicles) {
    const d = dist(state.player.x, state.player.y, v.x, v.y);
    if (d < maxDist && (!best || d < best.d)) best = { vehicle: v, d };
  }
  return best?.vehicle ?? null;
}

export function toggleVehicle(state) {
  const p = state.player;
  if (p.vehicleId) {
    const v = state.vehicles.find((x) => x.id === p.vehicleId);
    if (v.kind === 'boat') {
      // Step ashore: find the closest dry tile within a short swim.
      let spot = null;
      for (let r = 1; r <= 4 && !spot; r++) {
        for (let a = 0; a < 16 && !spot; a++) {
          const x = v.x + Math.cos(a / 16 * Math.PI * 2) * r * TILE;
          const y = v.y + Math.sin(a / 16 * Math.PI * 2) * r * TILE;
          if (canStand(state.world, x, y, 'foot') && !collides(state.world, x, y, 12)) spot = { x, y };
        }
      }
      if (!spot) { toast(state, 'No shore nearby — sail closer to land to step off.'); return false; }
      p.x = spot.x; p.y = spot.y;
    } else {
      p.x = v.x + Math.cos(v.angle + Math.PI / 2) * 34;
      p.y = v.y + Math.sin(v.angle + Math.PI / 2) * 34;
      if (!canStand(state.world, p.x, p.y, 'foot')) { p.x = v.x; p.y = v.y + 36; }
    }
    p.mode = 'foot'; p.vehicleId = null; p.vx = 0; p.vy = 0;
    state.events.push('exit');
    toast(state, `You step off the ${v.name.toLowerCase()}.`);
    refreshRoute(state, true);
    return true;
  }
  const v = nearestVehicle(state);
  if (!v) return false;
  p.mode = v.kind; p.vehicleId = v.id; p.x = v.x; p.y = v.y; p.angle = v.angle;
  state.events.push('enter');
  toast(state, v.kind === 'boat'
    ? 'Aboard the skiff — WASD to sail, F to step ashore.'
    : 'Aboard the windcart — fast on roads, F to hop off.');
  refreshRoute(state, true);
  return true;
}

// E key / mouse click interaction: quest pickup & delivery, or a chat.
export function interact(state) {
  const p = state.player, obj = objective(state);
  if (obj && dist(p.x, p.y, obj.x, obj.y) < TILE * 2.6 && p.mode === 'foot') {
    const q = obj.quest;
    if (!state.carrying) {
      state.carrying = true;
      banner(state, `Picked up: ${q.item}`, `${q.giver}: “${q.line}”`);
      burst(state, p.x, p.y - 20, '#ffd76a', 22);
      state.events.push('pickup');
    } else {
      state.carrying = false;
      state.coins += q.reward;
      state.deliveries++;
      state.questIndex++;
      burst(state, p.x, p.y - 24, '#7be495', 34, 170);
      if (state.questIndex >= QUESTS.length) {
        banner(state, 'ATLAS COMPLETE', `Every page delivered · +${q.reward} coins · the realm is yours to roam`, 8);
        state.events.push('complete');
      } else {
        const next = QUESTS[state.questIndex];
        banner(state, `Delivered! +${q.reward} coins`, `Next: ${next.item} — collect it here in ${obj.landmark.name}`);
        state.events.push('deliver');
      }
    }
    refreshRoute(state, true);
    return true;
  }
  let best = null;
  for (const npc of state.npcs) {
    const d = dist(p.x, p.y, npc.x, npc.y);
    if (d < 64 && (!best || d < best.d)) best = { npc, d };
  }
  if (best) {
    toast(state, `${best.npc.name}: “${best.npc.line}”`, 5);
    state.events.push('talk');
    return true;
  }
  return false;
}

function updatePrompt(state) {
  const p = state.player, obj = objective(state);
  state.prompt = null;
  if (p.vehicleId) {
    const v = state.vehicles.find((x) => x.id === p.vehicleId);
    state.prompt = { key: 'F', text: `Step off the ${v.name.toLowerCase()}` };
    return;
  }
  if (obj && dist(p.x, p.y, obj.x, obj.y) < TILE * 2.6) {
    state.prompt = { key: 'E', text: state.carrying ? `Deliver ${obj.quest.item}` : `Collect ${obj.quest.item} from ${obj.quest.giver}` };
    return;
  }
  const v = nearestVehicle(state);
  if (v) { state.prompt = { key: 'F', text: `Ride the ${v.name.toLowerCase()}` }; return; }
  for (const npc of state.npcs) {
    if (dist(p.x, p.y, npc.x, npc.y) < 64) { state.prompt = { key: 'E', text: `Talk to ${npc.name}` }; return; }
  }
}

const WEATHER_CYCLE = ['clear', 'clear', 'breeze', 'clear', 'rain', 'clear', 'breeze'];

export function update(state, dt, input = {}) {
  if (state.frozen || state.screen === 'pause' || state.screen === 'help') return;
  const world = state.world, p = state.player;
  state.time += dt;
  state.timeOfDay = (state.timeOfDay + dt / 480) % 1; // an 8-minute day
  const weather = WEATHER_CYCLE[Math.floor(state.time / 75) % WEATHER_CYCLE.length];
  state.weather = weather;
  state.rain += ((weather === 'rain' ? 1 : 0) - state.rain) * Math.min(1, dt * 0.7);

  const ix = clamp(input.x || 0, -1, 1), iy = clamp(input.y || 0, -1, 1);
  const moving = ix !== 0 || iy !== 0;
  const tile = tileAtPx(world, p.x, p.y);
  let speed = 178;
  if (p.mode === 'cart') speed = tile.road ? 315 : 185;
  if (p.mode === 'boat') speed = 335;
  const sprinting = input.sprint && p.mode === 'foot' && p.stamina > 0.02 && moving;
  if (sprinting) { speed = 268; p.stamina = Math.max(0, p.stamina - dt * 0.32); }
  else p.stamina = Math.min(1, p.stamina + dt * 0.22);
  if (p.mode === 'foot' && (tile.biome === 6 || tile.biome === 7)) speed *= 0.78; // rock & snow
  if (p.mode === 'foot' && tile.biome === 5 && !tile.road) speed *= 0.86; // forest

  const accel = p.mode === 'boat' ? 2.2 : 9;
  const len = Math.hypot(ix, iy) || 1;
  const tx = moving ? (ix / len) * speed : 0, ty = moving ? (iy / len) * speed : 0;
  p.vx += (tx - p.vx) * Math.min(1, dt * accel);
  p.vy += (ty - p.vy) * Math.min(1, dt * accel);

  p.dashCd = Math.max(0, p.dashCd - dt);
  if (input.dash && p.mode === 'foot' && p.dashCd === 0 && moving) {
    p.vx += (ix / len) * 330; p.vy += (iy / len) * 330;
    p.dashCd = 1.1;
    burst(state, p.x, p.y, '#cfe8ff', 10, 70);
    state.events.push('dash');
  }

  const radius = p.mode === 'foot' ? 12 : 17;
  const tryMove = (nx, ny) => canStand(world, nx, ny, p.mode)
    && (p.mode === 'boat' || !collides(world, nx, ny, radius));
  const oldX = p.x, oldY = p.y;
  if (tryMove(p.x + p.vx * dt, p.y)) p.x += p.vx * dt; else p.vx *= 0.25;
  if (tryMove(p.x, p.y + p.vy * dt)) p.y += p.vy * dt; else p.vy *= 0.25;
  state.distanceTravelled += dist(oldX, oldY, p.x, p.y);

  const vel = Math.hypot(p.vx, p.vy);
  if (vel > 14) {
    p.angle = Math.atan2(p.vy, p.vx);
    p.walkPhase += dt * vel * 0.055;
  } else if (typeof input.aimAngle === 'number') {
    p.angle = input.aimAngle;
  }
  if (p.vehicleId) {
    const v = state.vehicles.find((x) => x.id === p.vehicleId);
    v.x = p.x; v.y = p.y; v.angle = p.angle; v.vx = p.vx; v.vy = p.vy;
    if (p.mode === 'boat' && vel > 60 && state.rng() < dt * 22) {
      state.particles.push({
        x: p.x - Math.cos(p.angle) * 26, y: p.y - Math.sin(p.angle) * 26,
        vx: -p.vx * 0.12, vy: -p.vy * 0.12, life: 1.1, age: 0, color: '#dff4ff', size: 4.5, gravity: 0, wake: true,
      });
    }
  }

  // Discoveries and starshards.
  for (const lm of world.landmarks) {
    if (!state.discovered.has(lm.id) && dist(p.x, p.y, lm.x, lm.y) < TILE * 6) {
      state.discovered.add(lm.id);
      state.coins += 10;
      banner(state, lm.name, `${lm.blurb} · +10 discovery coins`);
      state.events.push('discover');
    }
  }
  for (const shard of world.shards) {
    if (!shard.taken && dist(p.x, p.y, shard.x, shard.y) < 30) {
      shard.taken = true;
      state.shards++;
      state.coins += 25;
      toast(state, `Starshard ${state.shards}/12 · +25 coins`);
      burst(state, shard.x, shard.y - 10, '#ffe98a', 20);
      state.events.push('shard');
    }
  }

  // Villagers amble around their home plaza; creatures graze and flee.
  for (const npc of state.npcs) {
    if (dist(npc.x, npc.y, p.x, p.y) > TILE * 30) continue;
    npc.wait -= dt;
    if (npc.wait <= 0) {
      const a = state.rng() * Math.PI * 2, r = state.rng() * TILE * 3;
      npc.tx = npc.homeX + Math.cos(a) * r;
      npc.ty = npc.homeY + Math.sin(a) * r * 0.8;
      npc.wait = 2.5 + state.rng() * 4;
    }
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (d > 6) {
      npc.angle = Math.atan2(npc.ty - npc.y, npc.tx - npc.x);
      npc.x += Math.cos(npc.angle) * 42 * dt;
      npc.y += Math.sin(npc.angle) * 42 * dt;
      npc.walkPhase += dt * 7;
    }
  }
  for (const c of state.creatures) {
    c.wander -= dt;
    const pd = dist(c.x, c.y, p.x, p.y);
    if (pd < 110) {
      c.angle = Math.atan2(c.y - p.y, c.x - p.x);
      c.vx = Math.cos(c.angle) * 150; c.vy = Math.sin(c.angle) * 150;
    } else if (c.wander <= 0) {
      c.angle = state.rng() * Math.PI * 2;
      const sp = state.rng() < 0.5 ? 0 : 34;
      c.vx = Math.cos(c.angle) * sp; c.vy = Math.sin(c.angle) * sp;
      c.wander = 2 + state.rng() * 4;
    }
    const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
    if (canStand(world, nx, ny, 'foot')) { c.x = nx; c.y = ny; } else { c.vx *= -1; c.vy *= -1; }
  }
  for (const b of state.birds) {
    b.x += b.speed * dt; b.phase += dt * 9;
    if (b.x > p.x + 900) { b.x = p.x - 900; b.y = p.y + (state.rng() - 0.5) * 800; }
  }

  for (const pt of state.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vy += (pt.gravity || 0) * dt;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);

  if (state.banner && state.time > state.banner.until) state.banner = null;
  if (state.toast && state.time > state.toast.until) state.toast = null;
  refreshRoute(state);
  updatePrompt(state);
  state.camera.x += (p.x - state.camera.x) * Math.min(1, dt * 5);
  state.camera.y += (p.y - state.camera.y) * Math.min(1, dt * 5);
}

export function setWaypoint(state, x, y) {
  state.waypoint = { x, y };
  state.routeMode = 'waypoint';
  refreshRoute(state, true);
  toast(state, 'Waypoint plotted — press Q to return to the quest route.');
}

// Screenshot scenes (?scene=1..4): frozen, reproducible moments that show the
// map, character, route, landmarks, task and vehicles at a glance.
export function applyScene(state, scene) {
  const world = state.world, p = state.player;
  state.screen = 'play';
  state.frozen = true;
  state.time = 120;
  const place = (lmId, dx, dy, angle) => {
    const lm = landmarkById(world, lmId);
    p.x = lm.x + dx; p.y = lm.y + dy; p.angle = angle; p.vx = 0; p.vy = 0;
    state.camera.x = p.x; state.camera.y = p.y;
    return lm;
  };
  const discover = (...ids) => ids.forEach((id) => state.discovered.add(id));

  if (scene === 1) {
    // Cover: Pearlmarket Town, carrying seed grain, gold route west to Millbrook.
    state.questIndex = 1; state.carrying = true; state.coins = 95; state.shards = 2;
    state.timeOfDay = 0.37; state.weather = 'clear'; state.rain = 0;
    discover('brinewick', 'pearlmarket', 'millbrook');
    place('pearlmarket', -TILE * 3.4, TILE * 2.4, -2.5);
    const cart = state.vehicles.find((v) => v.id === 'cart-pearlmarket');
    cart.x = p.x + 150; cart.y = p.y + 58; cart.angle = -0.4;
    toast(state, 'Route plotted: Seed Grain Sacks → Millbrook Farm', 999);
  } else if (scene === 2) {
    // Full atlas map open over Millbrook, route to Emberpine Camp.
    state.questIndex = 2; state.carrying = true; state.coins = 170; state.shards = 4;
    state.timeOfDay = 0.42;
    discover('brinewick', 'pearlmarket', 'millbrook', 'emberpine', 'lantern');
    place('millbrook', 0, TILE * 1.8, -2.8);
    state.screen = 'map';
  } else if (scene === 3) {
    // Sailing the skiff across the lake toward Sunken Bell Isle at golden hour.
    state.questIndex = 6; state.carrying = true; state.coins = 420; state.shards = 7;
    state.timeOfDay = 0.728; state.weather = 'breeze';
    discover('brinewick', 'pearlmarket', 'millbrook', 'emberpine', 'lantern', 'stonewatch');
    const isle = landmarkById(world, 'sunkenbell');
    const boat = state.vehicles.find((v) => v.id === 'skiff-pearlmarket');
    boat.x = isle.x - TILE * 9.5; boat.y = isle.y + TILE * 1.5; boat.angle = -0.12;
    p.mode = 'boat'; p.vehicleId = boat.id;
    p.x = boat.x; p.y = boat.y; p.angle = boat.angle;
    p.vx = 300; p.vy = -36;
    state.camera.x = p.x + TILE * 2.2; state.camera.y = p.y;
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        x: p.x - 30 - i * 15, y: p.y + Math.sin(i * 0.9) * 9 + (i % 3) * 4,
        vx: 0, vy: 0, life: 9, age: i * 0.12, color: '#dff4ff', size: 3.6 - i * 0.07, gravity: 0, wake: true,
      });
    }
    toast(state, 'Aboard the skiff — Sunken Bell Isle ahead', 999);
  } else if (scene === 4) {
    // Atlas complete: dusk celebration back home in Brinewick Village.
    state.questIndex = QUESTS.length; state.carrying = false;
    state.coins = 685; state.shards = 9; state.deliveries = QUESTS.length;
    state.timeOfDay = 0.745; state.weather = 'clear';
    discover(...world.landmarks.map((l) => l.id));
    place('brinewick', -TILE * 0.6, TILE * 2.3, -Math.PI / 2);
    let n = 0;
    for (const npc of state.npcs) {
      if (n >= 9) break;
      const a = (n / 9) * Math.PI * 2;
      npc.x = p.x + Math.cos(a) * 138; npc.y = p.y + Math.sin(a) * 84 - 22;
      npc.homeX = npc.x; npc.homeY = npc.y; npc.angle = a + Math.PI;
      n++;
    }
    banner(state, 'ATLAS COMPLETE', 'Pearl Atlas Page delivered · 8/8 quests · 9/12 starshards · 685 coins', 999);
    for (let i = 0; i < 46; i++) {
      state.particles.push({
        x: p.x + (state.rng() - 0.5) * 560, y: p.y - 40 - state.rng() * 230,
        vx: (state.rng() - 0.5) * 30, vy: 26 + state.rng() * 40,
        life: 9, age: state.rng() * 2, color: ['#ffd76a', '#7be495', '#ff9ecb', '#8fd0ff'][i % 4],
        size: 3 + state.rng() * 3, gravity: 12,
      });
    }
  } else if (scene === 0) {
    state.screen = 'title';
    state.timeOfDay = 0.4;
    const lm = landmarkById(world, 'pearlmarket');
    state.camera.x = lm.x; state.camera.y = lm.y + TILE;
    p.x = lm.x - TILE * 1.2; p.y = lm.y + TILE * 2.2; p.angle = -2.5;
  }
  world.shards.forEach((s, i) => { s.taken = i < state.shards; });
  refreshRoute(state, true);
  updatePrompt(state);
  return state;
}
