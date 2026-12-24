// Tidebound Atlas world generation: a seeded continent with a lake, a river,
// eight named landmarks, dirt roads and bridges between them, villages,
// forests and collectible starshards. Pure data + queries, no DOM, so Node
// tests can generate and verify the exact world the browser renders.

import { fbm, hash2, makeRng, clamp, smoothstep, dist } from './random.js';

export const TILE = 32;
export const WORLD_W = 220; // tiles
export const WORLD_H = 160;
export const WORLD_PX_W = WORLD_W * TILE;
export const WORLD_PX_H = WORLD_H * TILE;
export const DEFAULT_SEED = 'tidebound-atlas-1';

export const BIOME = {
  DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, MEADOW: 4, FOREST: 5, ROCK: 6, SNOW: 7,
};
export const BIOME_COLORS = ['#17557e', '#2b7fa8', '#e8d29a', '#69a854', '#8fbf5f', '#3e7d46', '#8a8d94', '#eef3f6'];
export const isWaterBiome = (b) => b === BIOME.DEEP || b === BIOME.WATER;

// The eight landmarks. Anchors are tile-space wishes; generation searches
// outward from each anchor for suitable ground, then flattens a plaza there.
export const LANDMARK_DEFS = [
  { id: 'brinewick', name: 'Brinewick Village', kind: 'village', ax: 34, ay: 122, icon: '⚓', blurb: 'Fishing village & ferry dock' },
  { id: 'pearlmarket', name: 'Pearlmarket Town', kind: 'town', ax: 104, ay: 96, icon: '✦', blurb: 'Market stalls & the Atlas guild' },
  { id: 'millbrook', name: 'Millbrook Farm', kind: 'farm', ax: 72, ay: 62, icon: '✿', blurb: 'Windmill, wheat & cider' },
  { id: 'emberpine', name: 'Emberpine Camp', kind: 'camp', ax: 30, ay: 52, icon: '♨', blurb: 'Woodcutters under tall pines' },
  { id: 'lantern', name: 'Lantern Lighthouse', kind: 'lighthouse', ax: 188, ay: 128, icon: '☀', blurb: 'Guides skiffs home at dusk' },
  { id: 'stonewatch', name: 'Stonewatch Keep', kind: 'keep', ax: 168, ay: 52, icon: '♜', blurb: 'Old watchtower over the pass' },
  { id: 'frostcap', name: 'Frostcap Shrine', kind: 'shrine', ax: 118, ay: 18, icon: '❄', blurb: 'Crystal shrine in the snow' },
  { id: 'sunkenbell', name: 'Sunken Bell Isle', kind: 'isle', ax: 156, ay: 104, icon: '♪', blurb: 'A bell that rings under water' },
];

// Roads join these landmark pairs; the road builder bridges water it must cross.
const ROAD_LINKS = [
  ['brinewick', 'pearlmarket'], ['pearlmarket', 'millbrook'], ['millbrook', 'emberpine'],
  ['pearlmarket', 'lantern'], ['pearlmarket', 'stonewatch'], ['stonewatch', 'frostcap'],
  ['millbrook', 'frostcap'], ['brinewick', 'millbrook'],
];

const tileIndex = (x, y) => y * WORLD_W + x;
export const inWorld = (tx, ty) => tx >= 0 && ty >= 0 && tx < WORLD_W && ty < WORLD_H;

function elevationAt(tx, ty, seedNum) {
  const nx = tx / WORLD_W, ny = ty / WORLD_H;
  let e = 0.17 + fbm(tx / 34, ty / 34, seedNum, 4) * 0.72 + fbm(tx / 11, ty / 11, seedNum + 7, 3) * 0.20;
  // Sea falls away at the map edges so the continent reads as one island realm.
  const edge = Math.min(nx, 1 - nx, ny, 1 - ny);
  e -= smoothstep(0.15, 0.0, edge) * 0.55;
  // Northern mountain spine (Frostcap) and north-east hills (Stonewatch).
  e += Math.exp(-(((tx - 118) / 38) ** 2 + ((ty - 6) / 24) ** 2)) * 0.46;
  e += Math.exp(-(((tx - 172) / 34) ** 2 + ((ty - 44) / 30) ** 2)) * 0.20;
  e += Math.exp(-(((tx - 40) / 40) ** 2 + ((ty - 46) / 34) ** 2)) * 0.10; // Emberpine rise
  // The great lake east of Pearlmarket, with Sunken Bell Isle rising inside it.
  const lake = Math.exp(-(((tx - 156) / 30) ** 2 + ((ty - 104) / 24) ** 2));
  e -= lake * 0.66;
  e += Math.exp(-(((tx - 156) / 9) ** 2 + ((ty - 104) / 7) ** 2)) * 0.95;
  // A river wandering from the lake to the southern sea.
  const riverX = 150 + Math.sin(ty / 13) * 9;
  if (ty > 108) e -= Math.exp(-(((tx - riverX) / 3.2) ** 2)) * 0.4 * smoothstep(108, 124, ty);
  // Gentle southern lowlands where the villages sit.
  e -= smoothstep(0.62, 1.0, ny) * 0.05;
  return e;
}

function biomeFor(e, moisture) {
  if (e < 0.30) return BIOME.DEEP;
  if (e < 0.385) return BIOME.WATER;
  if (e < 0.425) return BIOME.SAND;
  if (e > 0.94) return BIOME.SNOW;
  if (e > 0.83) return BIOME.ROCK;
  if (moisture > 0.58 && e < 0.80) return BIOME.FOREST;
  if (moisture < 0.38) return BIOME.MEADOW;
  return BIOME.GRASS;
}

function findLandmarkSpot(def, biome, taken) {
  if (def.kind === 'isle') return { tx: def.ax, ty: def.ay };
  // Spiral search for dry, gentle ground near the anchor, away from other landmarks.
  for (let r = 0; r < 46; r++) {
    for (let a = 0; a < Math.max(1, r * 8); a++) {
      const ang = (a / Math.max(1, r * 8)) * Math.PI * 2;
      const tx = Math.round(def.ax + Math.cos(ang) * r);
      const ty = Math.round(def.ay + Math.sin(ang) * r * 0.8);
      if (!inWorld(tx, ty) || tx < 6 || ty < 6 || tx > WORLD_W - 7 || ty > WORLD_H - 7) continue;
      const b = biome[tileIndex(tx, ty)];
      const okKind = def.kind === 'shrine' ? (b >= BIOME.GRASS) : (b >= BIOME.SAND && b <= BIOME.FOREST);
      if (!okKind) continue;
      if (taken.some((t) => dist(tx, ty, t.tx, t.ty) < 26)) continue;
      // Most of the plaza ring must already be land (the isle and lighthouse hug water).
      let land = 0, total = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        total++; if (!isWaterBiome(biome[tileIndex(tx + dx, ty + dy)])) land++;
      }
      if (land / total < (def.kind === 'isle' || def.kind === 'lighthouse' ? 0.42 : 0.72)) continue;
      return { tx, ty };
    }
  }
  return { tx: def.ax, ty: def.ay };
}

// A* over the tile grid. costFn(tx,ty) returns Infinity for impassable tiles.
export function findPath(world, sx, sy, gx, gy, costFn) {
  const open = new MinHeap();
  const came = new Map(), gScore = new Map();
  const key = (x, y) => y * WORLD_W + x;
  const start = key(sx, sy), goal = key(gx, gy);
  gScore.set(start, 0);
  open.push(start, Math.hypot(gx - sx, gy - sy));
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];
  let guard = 0;
  while (open.size && guard++ < 60000) {
    const cur = open.pop();
    if (cur === goal) {
      const path = [];
      let node = cur;
      while (node !== undefined) { path.push({ tx: node % WORLD_W, ty: Math.floor(node / WORLD_W) }); node = came.get(node); }
      return path.reverse();
    }
    const cx = cur % WORLD_W, cy = Math.floor(cur / WORLD_W);
    for (const [dx, dy, step] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!inWorld(nx, ny)) continue;
      const c = costFn(nx, ny);
      if (!Number.isFinite(c)) continue;
      const nk = key(nx, ny);
      const g = (gScore.get(cur) ?? Infinity) + step * c;
      if (g < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, g);
        came.set(nk, cur);
        open.push(nk, g + Math.hypot(gx - nx, gy - ny));
      }
    }
  }
  return null;
}

class MinHeap {
  constructor() { this.keys = []; this.prio = []; }
  get size() { return this.keys.length; }
  push(key, p) {
    this.keys.push(key); this.prio.push(p);
    let i = this.keys.length - 1;
    while (i > 0) { const parent = (i - 1) >> 1; if (this.prio[parent] <= this.prio[i]) break; this.swap(i, parent); i = parent; }
  }
  pop() {
    const top = this.keys[0], last = this.keys.pop(), lastP = this.prio.pop();
    if (this.keys.length) {
      this.keys[0] = last; this.prio[0] = lastP;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < this.keys.length && this.prio[l] < this.prio[m]) m = l;
        if (r < this.keys.length && this.prio[r] < this.prio[m]) m = r;
        if (m === i) break; this.swap(i, m); i = m;
      }
    }
    return top;
  }
  swap(a, b) {
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
    [this.prio[a], this.prio[b]] = [this.prio[b], this.prio[a]];
  }
}

function buildRoads(world) {
  const byId = Object.fromEntries(world.landmarks.map((l) => [l.id, l]));
  const cost = (tx, ty) => {
    const b = world.biome[tileIndex(tx, ty)];
    if (world.road[tileIndex(tx, ty)]) return 0.55; // reuse existing roads
    if (isWaterBiome(b)) return 14; // bridge only when truly needed
    if (b === BIOME.SNOW) return 5;
    if (b === BIOME.ROCK) return 3.4;
    if (b === BIOME.FOREST) return 1.7;
    if (b === BIOME.SAND) return 1.3;
    return 1;
  };
  for (const [aId, bId] of ROAD_LINKS) {
    const a = byId[aId], b = byId[bId];
    const path = findPath(world, a.tx, a.ty, b.tx, b.ty, cost);
    if (!path) continue;
    for (const p of path) {
      world.road[tileIndex(p.tx, p.ty)] = 1;
      if (isWaterBiome(world.biome[tileIndex(p.tx, p.ty)])) world.bridge[tileIndex(p.tx, p.ty)] = 1;
    }
    world.roadPaths.push({ from: aId, to: bId, path });
  }
}

const HOUSE_STYLES = {
  village: ['#b5523c', '#c96f4a', '#a34a52', '#d08a4e'],
  town: ['#7a4a8c', '#b5523c', '#3f6d8e', '#c9862f', '#5d8a4a'],
  farm: ['#a34a2e', '#c9862f'],
  camp: ['#6d4a2f', '#7d5a38'],
  lighthouse: ['#e8e2d4'],
  keep: ['#9aa0a8'],
  shrine: ['#bfe3ee'],
  isle: ['#8fb8a8'],
};

function scatterDecor(world, rng) {
  const decor = [], colliders = [];
  const nearLandmark = (tx, ty, r) => world.landmarks.some((l) => dist(tx, ty, l.tx, l.ty) < r);
  for (let ty = 2; ty < WORLD_H - 2; ty++) {
    for (let tx = 2; tx < WORLD_W - 2; tx++) {
      const i = tileIndex(tx, ty), b = world.biome[i];
      if (world.road[i] || world.plaza[i]) continue;
      const h = hash2(tx, ty, world.seedNum + 31);
      const px = (tx + 0.5 + (hash2(tx, ty, 7) - 0.5) * 0.6) * TILE;
      const py = (ty + 0.5 + (hash2(tx, ty, 13) - 0.5) * 0.6) * TILE;
      if ((b === BIOME.FOREST && h < 0.62) || (b === BIOME.GRASS && h < 0.07) || (b === BIOME.MEADOW && h < 0.03)) {
        if (nearLandmark(tx, ty, 5)) continue;
        const pine = b === BIOME.FOREST && hash2(tx, ty, 17) < 0.55;
        decor.push({ kind: pine ? 'pine' : 'tree', x: px, y: py, s: 0.85 + hash2(tx, ty, 19) * 0.7, hue: hash2(tx, ty, 23) });
        colliders.push({ x: px, y: py, r: 9 });
      } else if ((b === BIOME.ROCK || b === BIOME.SNOW) && h < 0.16) {
        decor.push({ kind: 'rock', x: px, y: py, s: 0.7 + h * 2.2, hue: hash2(tx, ty, 29) });
        colliders.push({ x: px, y: py, r: 11 });
      } else if (b === BIOME.SAND && h < 0.05) {
        decor.push({ kind: 'palm', x: px, y: py, s: 0.9 + h * 3, hue: hash2(tx, ty, 37) });
        colliders.push({ x: px, y: py, r: 8 });
      } else if ((b === BIOME.MEADOW || b === BIOME.GRASS) && h > 0.93) {
        decor.push({ kind: 'flowers', x: px, y: py, s: 1, hue: hash2(tx, ty, 41) });
      } else if (b === BIOME.WATER && h > 0.965) {
        decor.push({ kind: 'reeds', x: px, y: py, s: 1, hue: hash2(tx, ty, 43) });
      }
    }
  }
  // Buildings ring each landmark plaza; the landmark itself gets a hero structure.
  for (const lm of world.landmarks) {
    const roofs = HOUSE_STYLES[lm.kind];
    const count = { village: 7, town: 10, farm: 4, camp: 5, lighthouse: 2, keep: 3, shrine: 0, isle: 1 }[lm.kind];
    for (let n = 0; n < count; n++) {
      const ang = (n / Math.max(1, count)) * Math.PI * 2 + rng() * 0.5;
      const rad = (3.6 + rng() * 2.6) * TILE;
      const x = lm.x + Math.cos(ang) * rad, y = lm.y + Math.sin(ang) * rad * 0.82;
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (!inWorld(tx, ty) || isWaterBiome(world.biome[tileIndex(tx, ty)])) continue;
      if (world.road[tileIndex(tx, ty)]) continue;
      const w = 44 + rng() * 26, hgt = 36 + rng() * 18;
      decor.push({ kind: lm.kind === 'camp' ? 'tent' : 'house', x, y, w, h: hgt, roof: roofs[n % roofs.length], hue: rng(), landmark: lm.id });
      colliders.push({ x, y: y + 4, r: Math.max(w, hgt) * 0.42 });
    }
    decor.push({ kind: 'hero', hero: lm.kind, x: lm.x, y: lm.y - TILE * 1.1, landmark: lm.id, hue: rng() });
    colliders.push({ x: lm.x, y: lm.y - TILE * 1.1 + 6, r: lm.kind === 'keep' ? 44 : 30 });
    // Plaza props: lamps, crates, a signpost naming the place.
    for (let n = 0; n < 4; n++) {
      const ang = n * Math.PI / 2 + 0.4;
      decor.push({ kind: 'lamp', x: lm.x + Math.cos(ang) * TILE * 2.2, y: lm.y + Math.sin(ang) * TILE * 1.8, hue: rng() });
    }
    decor.push({ kind: 'sign', x: lm.x + TILE * 2.7, y: lm.y + TILE * 1.9, label: lm.name, hue: 0 });
    if (lm.kind === 'town') {
      for (let n = 0; n < 5; n++) {
        decor.push({ kind: 'stall', x: lm.x + (n - 2) * 58, y: lm.y + TILE * 2.4, roof: roofs[n % roofs.length], hue: rng() });
        colliders.push({ x: lm.x + (n - 2) * 58, y: lm.y + TILE * 2.4, r: 24 });
      }
    }
  }
  // Starshards: optional collectibles sprinkled at scenic spots.
  const shards = [];
  let guard = 0;
  while (shards.length < 12 && guard++ < 4000) {
    const tx = 8 + Math.floor(rng() * (WORLD_W - 16)), ty = 8 + Math.floor(rng() * (WORLD_H - 16));
    const b = world.biome[tileIndex(tx, ty)];
    if (isWaterBiome(b) || world.road[tileIndex(tx, ty)]) continue;
    const x = (tx + 0.5) * TILE, y = (ty + 0.5) * TILE;
    if (shards.some((s) => dist(x, y, s.x, s.y) < TILE * 14)) continue;
    shards.push({ id: shards.length, x, y, taken: false });
  }
  world.decor = decor;
  world.colliders = colliders;
  world.shards = shards;
}

export function generateWorld(seed = DEFAULT_SEED) {
  const rng = makeRng(seed);
  const seedNum = Math.floor(rng() * 1e9);
  const biome = new Uint8Array(WORLD_W * WORLD_H);
  const elev = new Float32Array(WORLD_W * WORLD_H);
  for (let ty = 0; ty < WORLD_H; ty++) {
    for (let tx = 0; tx < WORLD_W; tx++) {
      const e = elevationAt(tx, ty, seedNum);
      const moisture = fbm(tx / 26 + 40, ty / 26 + 40, seedNum + 3, 3);
      elev[tileIndex(tx, ty)] = e;
      biome[tileIndex(tx, ty)] = biomeFor(e, moisture);
    }
  }
  const world = {
    seed, seedNum, biome, elev,
    road: new Uint8Array(WORLD_W * WORLD_H),
    bridge: new Uint8Array(WORLD_W * WORLD_H),
    plaza: new Uint8Array(WORLD_W * WORLD_H),
    landmarks: [], roadPaths: [], decor: [], colliders: [], shards: [],
  };
  const taken = [];
  for (const def of LANDMARK_DEFS) {
    const spot = findLandmarkSpot(def, biome, taken);
    taken.push(spot);
    const lm = { ...def, tx: spot.tx, ty: spot.ty, x: (spot.tx + 0.5) * TILE, y: (spot.ty + 0.5) * TILE };
    world.landmarks.push(lm);
    // Flatten a walkable plaza so every landmark is reachable and readable.
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > 18) continue;
      const tx = spot.tx + dx, ty = spot.ty + dy;
      if (!inWorld(tx, ty)) continue;
      const i = tileIndex(tx, ty);
      if (isWaterBiome(biome[i]) && dx * dx + dy * dy > 4) continue; // keep the shoreline
      if (isWaterBiome(biome[i])) biome[i] = BIOME.SAND;
      if (biome[i] === BIOME.FOREST || biome[i] === BIOME.ROCK) biome[i] = BIOME.GRASS;
      world.plaza[i] = 1;
    }
  }
  buildRoads(world);
  scatterDecor(world, rng);
  world.minimapRuns = buildMinimapRuns(world);
  world.stats = worldStats(world);
  return world;
}

// Horizontal color runs per row, so minimap/full-map drawing stays cheap.
function buildMinimapRuns(world) {
  const rows = [];
  for (let ty = 0; ty < WORLD_H; ty++) {
    const runs = [];
    let start = 0, color = tileMapColor(world, 0, ty);
    for (let tx = 1; tx <= WORLD_W; tx++) {
      const c = tx < WORLD_W ? tileMapColor(world, tx, ty) : null;
      if (c !== color) { runs.push({ x: start, w: tx - start, color }); start = tx; color = c; }
    }
    rows.push(runs);
  }
  return rows;
}

export function tileMapColor(world, tx, ty) {
  const i = tileIndex(tx, ty);
  if (world.bridge[i]) return '#a9805a';
  if (world.road[i]) return '#d9bd8a';
  if (world.plaza[i]) return '#cbb98d';
  return BIOME_COLORS[world.biome[i]];
}

function worldStats(world) {
  const counts = {};
  for (const b of world.biome) counts[b] = (counts[b] || 0) + 1;
  let roads = 0, bridges = 0;
  for (let i = 0; i < world.road.length; i++) { roads += world.road[i]; bridges += world.bridge[i]; }
  return { counts, roads, bridges, decor: world.decor.length, landmarks: world.landmarks.length };
}

export const tileAtPx = (world, x, y) => {
  const tx = clamp(Math.floor(x / TILE), 0, WORLD_W - 1);
  const ty = clamp(Math.floor(y / TILE), 0, WORLD_H - 1);
  return { tx, ty, biome: world.biome[tileIndex(tx, ty)], road: !!world.road[tileIndex(tx, ty)], bridge: !!world.bridge[tileIndex(tx, ty)] };
};

// Can a traveller stand here? mode: 'foot' | 'cart' | 'boat'.
export function canStand(world, x, y, mode) {
  if (x < TILE || y < TILE || x > WORLD_PX_W - TILE || y > WORLD_PX_H - TILE) return false;
  const t = tileAtPx(world, x, y);
  if (mode === 'boat') return isWaterBiome(t.biome) && !t.bridge;
  if (isWaterBiome(t.biome) && !t.bridge) return false;
  return true;
}

export function collides(world, x, y, radius) {
  for (const c of world.colliders) {
    const dx = x - c.x, dy = y - c.y, rr = radius + c.r;
    if (dx * dx + dy * dy < rr * rr) return true;
  }
  return false;
}

// Route for the quest line: prefer roads, allow bridges, avoid deep forest.
export function routeTo(world, fromX, fromY, toX, toY, mode = 'foot') {
  const sx = clamp(Math.floor(fromX / TILE), 0, WORLD_W - 1), sy = clamp(Math.floor(fromY / TILE), 0, WORLD_H - 1);
  const gx = clamp(Math.floor(toX / TILE), 0, WORLD_W - 1), gy = clamp(Math.floor(toY / TILE), 0, WORLD_H - 1);
  const cost = (tx, ty) => {
    const i = tileIndex(tx, ty), b = world.biome[i];
    if (mode === 'boat') return isWaterBiome(b) && !world.bridge[i] ? 1 : Infinity;
    if (world.bridge[i]) return 0.8;
    if (isWaterBiome(b)) return Infinity;
    if (world.road[i]) return 0.6;
    if (b === BIOME.FOREST) return 2.2;
    if (b === BIOME.ROCK || b === BIOME.SNOW) return 2.6;
    return 1.15;
  };
  const path = findPath(world, sx, sy, gx, gy, cost);
  if (!path) return [{ x: toX, y: toY }];
  // Simplify: keep every few tiles plus direction changes.
  const pts = path.filter((p, i) => i % 3 === 0 || i === path.length - 1)
    .map((p) => ({ x: (p.tx + 0.5) * TILE, y: (p.ty + 0.5) * TILE }));
  pts.push({ x: toX, y: toY });
  return pts;
}

export function landmarkById(world, id) {
  return world.landmarks.find((l) => l.id === id);
}

// A stable fingerprint for determinism tests.
export function worldHash(world) {
  let h = 2166136261 >>> 0;
  const mix = (v) => { h ^= v & 0xff; h = Math.imul(h, 16777619); };
  for (let i = 0; i < world.biome.length; i += 7) mix(world.biome[i] * 31 + world.road[i] * 7 + world.bridge[i]);
  for (const lm of world.landmarks) { mix(lm.tx); mix(lm.ty); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
