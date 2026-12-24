// Tidebound Atlas rendering: a flat, storybook top-down style drawn entirely
// with canvas paths (no images, no fonts to load). Terrain, villages, the
// gold quest route, villagers, vehicles, weather, day cycle, HUD, minimap,
// full atlas map, title and help screens all live here.

import { TILE, WORLD_W, WORLD_H, WORLD_PX_W, WORLD_PX_H, BIOME, BIOME_COLORS } from './world.js';
import { currentQuest, objective } from './state.js';
import { hash2, clamp, lerp, dist } from './random.js';

const INK = '#17303a';
const PARCHMENT = '#f3e5c3';
const GOLD = '#ffd76a';
const PANEL = 'rgba(15,34,42,0.86)';
const PANEL_EDGE = 'rgba(255,215,106,0.55)';

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
const TILE_SHADES = BIOME_COLORS.map((c, i) => { const a = i <= 1 ? 5 : 8; return [shade(c, -a), shade(c, -a / 2), c, shade(c, a * 0.7)]; });

function circle(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function ellipse(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function poly(ctx, pts, fill, stroke, lineWidth = 2) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r); ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h); ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r); ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, r = 14, fill = PANEL, edge = PANEL_EDGE) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 1.6; ctx.stroke();
}
function text(ctx, str, x, y, font, color = '#fff8e7', align = 'left', baseline = 'middle') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}
function wrapText(ctx, str, x, y, maxWidth, lineHeight, font, color, align = 'left') {
  ctx.font = font;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, yy, font, color, align);
      line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, font, color, align);
  return yy + lineHeight;
}
const FONT = {
  title: '700 74px Georgia, serif',
  h1: '700 30px Georgia, serif',
  h2: '700 19px Georgia, serif',
  body: '600 15px system-ui, sans-serif',
  small: '600 13px system-ui, sans-serif',
  tiny: '600 11px system-ui, sans-serif',
};

// Sun height in [-1,1]: 0.25 = dawn, 0.5 = noon, 0.75 = dusk.
export const sunHeight = (t) => Math.sin((t - 0.25) * Math.PI * 2);
export function clockLabel(t) {
  const hours = Math.floor(t * 24), mins = Math.floor((t * 24 - hours) * 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function drawTile(ctx, world, tx, ty, sx, sy, time) {
  const i = ty * WORLD_W + tx;
  const biome = world.biome[i];
  const h = hash2(tx, ty, world.seedNum + 5);
  ctx.fillStyle = TILE_SHADES[biome][Math.floor(h * 4) % 4];
  ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
  if (biome === BIOME.WATER || biome === BIOME.DEEP) {
    // Animated wave glints drifting with time.
    const ph = hash2(tx, ty, 91) * 9;
    const a = 0.16 + 0.14 * Math.sin(time * 1.7 + ph + tx * 0.4);
    if (a > 0.2) {
      ctx.strokeStyle = `rgba(220,245,255,${a.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const wy = sy + 9 + hash2(tx, ty, 93) * 14;
      ctx.moveTo(sx + 5, wy);
      ctx.lineTo(sx + 15, wy - 3);
      ctx.lineTo(sx + 25, wy);
      ctx.stroke();
    }
    return;
  }
  if (world.plaza[i] && biome !== BIOME.SAND && biome !== BIOME.SNOW) {
    ctx.fillStyle = 'rgba(203,185,141,0.38)';
    roundRectPath(ctx, sx + 3, sy + 3, TILE - 6, TILE - 6, 10); ctx.fill();
    if (h > 0.45) circle(ctx, sx + 8 + h * 16, sy + 8 + hash2(tx, ty, 3) * 16, 3.4, 'rgba(170,150,110,0.55)');
  }
  if (world.bridge[i]) {
    ctx.fillStyle = '#9a7350'; ctx.fillRect(sx, sy + 3, TILE + 1, TILE - 6);
    ctx.fillStyle = '#7d5a3c';
    for (let k = 0; k < 4; k++) ctx.fillRect(sx + 3 + k * 8, sy + 3, 2.4, TILE - 6);
    ctx.fillStyle = '#6d4c30';
    ctx.fillRect(sx, sy + 2, TILE + 1, 3); ctx.fillRect(sx, sy + TILE - 5, TILE + 1, 3);
    return;
  }
  if (world.road[i]) {
    ctx.fillStyle = '#d9bd8a';
    roundRectPath(ctx, sx - 2, sy + 5, TILE + 4, TILE - 10, 9); ctx.fill();
    if (h > 0.5) circle(ctx, sx + 7 + h * 18, sy + 12 + hash2(tx, ty, 11) * 9, 2.2, 'rgba(160,128,84,0.8)');
    return;
  }
  if (biome === BIOME.GRASS || biome === BIOME.MEADOW || biome === BIOME.FOREST) {
    if (h > 0.74) {
      ctx.strokeStyle = biome === BIOME.MEADOW ? 'rgba(255,240,170,0.6)' : 'rgba(46,104,52,0.45)';
      ctx.lineWidth = 1.8;
      const gx = sx + 6 + h * 20, gy = sy + 20;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8);
      ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 5, gy - 9);
      ctx.stroke();
    }
    if (biome === BIOME.MEADOW && h > 0.82) circle(ctx, sx + 8 + h * 14, sy + 9, 2.6, h > 0.91 ? '#ff9ecb' : '#fff3a6');
  } else if (biome === BIOME.SAND) {
    if (h > 0.5) circle(ctx, sx + 7 + h * 18, sy + 8 + hash2(tx, ty, 21) * 16, 1.9, 'rgba(190,160,105,0.8)');
  } else if (biome === BIOME.ROCK) {
    poly(ctx, [[sx + 4, sy + 26], [sx + 15, sy + 8 + h * 6], [sx + 28, sy + 26]], 'rgba(255,255,255,0.13)');
  } else if (biome === BIOME.SNOW) {
    if (h > 0.6) circle(ctx, sx + 8 + h * 16, sy + 10 + hash2(tx, ty, 27) * 12, 2.1, 'rgba(255,255,255,0.95)');
  }
}

function drawTerrain(ctx, state, cam, vw, vh) {
  const world = state.world;
  ctx.fillStyle = '#17557e'; ctx.fillRect(0, 0, vw, vh);
  const x0 = Math.max(0, Math.floor(cam.x / TILE) - 1), x1 = Math.min(WORLD_W - 1, Math.ceil((cam.x + vw) / TILE) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TILE) - 1), y1 = Math.min(WORLD_H - 1, Math.ceil((cam.y + vh) / TILE) + 1);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      drawTile(ctx, world, tx, ty, tx * TILE - cam.x, ty * TILE - cam.y, state.time);
    }
  }
}

function drawRoute(ctx, state, cam) {
  const pts = [{ x: state.player.x, y: state.player.y }, ...state.route];
  if (pts.length < 2) return;
  const toScreen = (p) => [p.x - cam.x, p.y - cam.y];
  for (const [width, color, dash] of [[7, 'rgba(23,48,58,0.55)', []], [4, GOLD, [13, 10]]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.lineDashOffset = -state.time * 34;
    ctx.beginPath();
    pts.forEach((p, i) => { const [x, y] = toScreen(p); i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
    ctx.stroke();
  }
  ctx.setLineDash([]);
  if (state.waypoint && state.routeMode === 'waypoint') {
    const [x, y] = toScreen(state.waypoint);
    poly(ctx, [[x, y - 30], [x + 17, y - 22], [x, y - 14]], '#ff7a6b', INK, 1.6);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 30); ctx.stroke();
  }
}

function drawObjectiveMarker(ctx, state, cam) {
  const obj = objective(state);
  if (!obj) return;
  const x = obj.x - cam.x, y = obj.y - cam.y;
  const bob = Math.sin(state.time * 3.2) * 6;
  // Beacon of light so the task reads from anywhere on screen.
  ctx.fillStyle = 'rgba(255,215,106,0.20)';
  poly(ctx, [[x - 7, y - 150], [x + 7, y - 150], [x + 22, y], [x - 22, y]], 'rgba(255,215,106,0.20)');
  ellipse(ctx, x, y, 34 + Math.sin(state.time * 3.2) * 5, 12, 'rgba(255,215,106,0.35)');
  poly(ctx, [[x, y - 78 + bob], [x + 15, y - 58 + bob], [x, y - 38 + bob], [x - 15, y - 58 + bob]], GOLD, INK, 2.4);
  circle(ctx, x, y - 58 + bob, 4.5, INK);
  const label = state.carrying ? `Deliver: ${obj.quest.item}` : `Collect: ${obj.quest.item}`;
  ctx.font = FONT.small;
  const w = ctx.measureText(label).width + 22;
  panel(ctx, x - w / 2, y - 116 + bob, w, 27, 13, 'rgba(23,48,58,0.88)', PANEL_EDGE);
  text(ctx, label, x, y - 102 + bob, FONT.small, GOLD, 'center');
}

function drawShadow(ctx, x, y, rx, ry = rx * 0.36) {
  ellipse(ctx, x + 3, y + 4, rx, ry, 'rgba(20,40,30,0.28)');
}

function drawTree(ctx, d, x, y, time) {
  const s = d.s, sway = Math.sin(time * 1.3 + d.x * 0.02) * 1.6;
  drawShadow(ctx, x, y + 6, 20 * s);
  ctx.fillStyle = '#6d4c30'; ctx.fillRect(x - 3.4 * s, y - 8 * s, 6.8 * s, 16 * s);
  const greens = ['#2e6b3e', '#3e7d46', '#4c9455', '#5da862'];
  const base = greens[Math.floor(d.hue * 4) % 4];
  circle(ctx, x + sway, y - 26 * s, 21 * s, shade(base, -16));
  circle(ctx, x - 13 * s + sway, y - 15 * s, 15 * s, base);
  circle(ctx, x + 13 * s + sway, y - 15 * s, 15 * s, shade(base, 8));
  circle(ctx, x + sway, y - 32 * s, 16 * s, shade(base, 18));
  if (d.hue > 0.72) { circle(ctx, x - 8 * s, y - 24 * s, 3 * s, '#e85d5d'); circle(ctx, x + 9 * s, y - 18 * s, 3 * s, '#e85d5d'); }
}

function drawPine(ctx, d, x, y) {
  const s = d.s;
  drawShadow(ctx, x, y + 6, 17 * s);
  ctx.fillStyle = '#5d4028'; ctx.fillRect(x - 3 * s, y - 6 * s, 6 * s, 13 * s);
  const greens = ['#24513a', '#2c6247', '#357354'];
  for (let i = 0; i < 3; i++) {
    const w = (24 - i * 6) * s, top = y - (18 + i * 15) * s;
    poly(ctx, [[x - w / 2, top + 18 * s], [x, top], [x + w / 2, top + 18 * s]], greens[i], 'rgba(20,50,36,0.35)', 1.4);
  }
}

function drawHouse(ctx, d, x, y) {
  const w = d.w, h = d.h;
  drawShadow(ctx, x, y + h * 0.42, w * 0.56);
  ctx.fillStyle = '#f0e2c8'; ctx.fillRect(x - w / 2, y - h * 0.42, w, h * 0.84);
  ctx.fillStyle = '#d9c49c'; ctx.fillRect(x - w / 2, y + h * 0.18, w, h * 0.24);
  poly(ctx, [[x - w * 0.62, y - h * 0.38], [x, y - h * 1.08], [x + w * 0.62, y - h * 0.38]], d.roof, 'rgba(60,32,20,0.45)', 2);
  poly(ctx, [[x, y - h * 1.08], [x + w * 0.62, y - h * 0.38], [x + w * 0.2, y - h * 0.38]], shade(d.roof, -26));
  ctx.fillStyle = '#6d4c30'; ctx.fillRect(x - 6, y + h * 0.02, 12, h * 0.4);
  circle(ctx, x + 3.4, y + h * 0.22, 1.8, GOLD);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillRect(x - w * 0.36, y - h * 0.16, 11, 11);
  ctx.fillRect(x + w * 0.36 - 11, y - h * 0.16, 11, 11);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1.6;
  ctx.strokeRect(x - w * 0.36, y - h * 0.16, 11, 11);
  ctx.strokeRect(x + w * 0.36 - 11, y - h * 0.16, 11, 11);
  if (d.hue > 0.55) { ctx.fillStyle = '#9a8a7a'; ctx.fillRect(x + w * 0.26, y - h * 0.98, 9, 17); }
}

function drawHero(ctx, d, x, y, time, sun) {
  drawShadow(ctx, x, y + 30, 46);
  if (d.hero === 'lighthouse') {
    if (sun < 0.25) { // rotating beam at dusk and night
      const a = time * 0.55;
      poly(ctx, [[x, y - 92], [x + Math.cos(a) * 330, y - 92 + Math.sin(a) * 120 - 34], [x + Math.cos(a) * 330, y - 92 + Math.sin(a) * 120 + 34]], 'rgba(255,236,160,0.20)');
    }
    poly(ctx, [[x - 20, y + 30], [x - 13, y - 78], [x + 13, y - 78], [x + 20, y + 30]], '#f4efe2', 'rgba(60,50,40,0.4)', 2);
    ctx.fillStyle = '#c94f4f';
    ctx.fillRect(x - 17.5, y - 52, 35, 17); ctx.fillRect(x - 15.5, y - 16, 31, 17);
    ctx.fillStyle = '#33424e'; ctx.fillRect(x - 16, y - 96, 32, 19);
    circle(ctx, x, y - 86, 8.5, sun < 0.3 ? '#ffe98a' : '#bfe3ee');
    poly(ctx, [[x - 20, y - 96], [x, y - 116], [x + 20, y - 96]], '#33424e');
  } else if (d.hero === 'keep') {
    ctx.fillStyle = '#a8adb5'; ctx.fillRect(x - 42, y - 58, 84, 88);
    ctx.fillStyle = '#8f959e';
    for (let i = 0; i < 6; i++) ctx.fillRect(x - 42 + i * 15, y - 72, 10, 16);
    for (const sx of [-52, 34]) {
      ctx.fillStyle = '#b4b9c1'; ctx.fillRect(x + sx, y - 86, 20, 116);
      poly(ctx, [[x + sx - 4, y - 86], [x + sx + 10, y - 112], [x + sx + 24, y - 86]], '#5d6d8a', INK, 1.6);
    }
    ctx.fillStyle = '#4a3a2c';
    ctx.beginPath(); ctx.arc(x, y + 30, 15, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 15, y + 12, 30, 18);
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(x - 26, y - 40, 9, 13); ctx.fillRect(x + 17, y - 40, 9, 13);
    const wave = Math.sin(time * 4) * 3;
    poly(ctx, [[x, y - 104], [x + 30, y - 96 + wave], [x, y - 86]], '#c94f4f', INK, 1.4);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(x, y - 72); ctx.lineTo(x, y - 106); ctx.stroke();
  } else if (d.hero === 'farm') {
    ctx.fillStyle = '#f0e2c8'; ctx.fillRect(x - 34, y - 16, 68, 46);
    poly(ctx, [[x - 42, y - 14], [x, y - 48], [x + 42, y - 14]], '#a34a2e', 'rgba(60,32,20,0.45)', 2);
    ctx.fillStyle = '#e8dcc2';
    poly(ctx, [[x - 13, y + 30], [x - 8, y - 92], [x + 8, y - 92], [x + 13, y + 30]], '#e8dcc2', 'rgba(90,70,50,0.4)', 2);
    const a = time * 0.8;
    for (let i = 0; i < 4; i++) {
      const ang = a + i * Math.PI / 2;
      const ex = x + Math.cos(ang) * 52, ey = y - 92 + Math.sin(ang) * 52;
      poly(ctx, [[x, y - 92], [ex, ey], [ex + Math.cos(ang + 1.2) * 15, ey + Math.sin(ang + 1.2) * 15]], 'rgba(244,238,222,0.94)', 'rgba(90,70,50,0.55)', 1.6);
    }
    circle(ctx, x, y - 92, 6, '#6d4c30');
  } else if (d.hero === 'town' || d.hero === 'village') {
    ctx.fillStyle = '#f4e8ce'; ctx.fillRect(x - 48, y - 34, 96, 64);
    poly(ctx, [[x - 58, y - 32], [x, y - 78], [x + 58, y - 32]], d.hero === 'town' ? '#7a4a8c' : '#b5523c', 'rgba(60,32,20,0.45)', 2);
    ctx.fillStyle = '#e8dcc2'; ctx.fillRect(x - 11, y - 104, 22, 34);
    poly(ctx, [[x - 15, y - 102], [x, y - 128], [x + 15, y - 102]], '#33424e');
    circle(ctx, x, y - 88, 9, '#fff8e7'); circle(ctx, x, y - 88, 9, null);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(x, y - 88); ctx.lineTo(x, y - 95); ctx.moveTo(x, y - 88); ctx.lineTo(x + 5, y - 85); ctx.stroke();
    ctx.fillStyle = '#6d4c30'; ctx.fillRect(x - 9, y - 2, 18, 32);
    ctx.fillStyle = '#ffe9a8';
    for (const wx of [-36, -20, 14, 30]) ctx.fillRect(x + wx, y - 18, 11, 13);
    const wave = Math.sin(time * 4.4) * 2.6;
    poly(ctx, [[x, y - 128], [x + 24, y - 121 + wave], [x, y - 113]], GOLD, INK, 1.3);
  } else if (d.hero === 'camp') {
    for (const [tx, ty, s] of [[-44, 8, 1], [40, 12, 0.9], [0, -6, 1.15]]) {
      poly(ctx, [[x + tx - 26 * s, y + ty + 22 * s], [x + tx, y + ty - 30 * s], [x + tx + 26 * s, y + ty + 22 * s]], '#7d5a38', 'rgba(50,34,20,0.5)', 2);
      poly(ctx, [[x + tx - 8 * s, y + ty + 22 * s], [x + tx, y + ty - 8 * s], [x + tx + 8 * s, y + ty + 22 * s]], '#4a3520');
    }
    const fl = 1 + Math.sin(time * 11) * 0.14;
    circle(ctx, x, y + 30, 15, 'rgba(90,60,40,0.8)');
    poly(ctx, [[x - 9, y + 34], [x, y + 34 - 30 * fl], [x + 9, y + 34]], '#ff8a3c');
    poly(ctx, [[x - 5, y + 34], [x, y + 34 - 19 * fl], [x + 5, y + 34]], '#ffd76a');
    if (sun < 0.3) circle(ctx, x, y + 22, 52, 'rgba(255,170,80,0.14)');
  } else if (d.hero === 'shrine' || d.hero === 'isle') {
    ellipse(ctx, x, y + 26, 52, 16, d.hero === 'shrine' ? 'rgba(220,238,248,0.9)' : 'rgba(180,205,190,0.9)');
    for (const [cx, s, lean] of [[-44, 0.85, -0.2], [-24, 0.6, -0.3], [44, 0.95, 0.2], [24, 0.65, 0.3], [0, 0.5, 0]]) {
      const glow = 0.75 + Math.sin(time * 2.4 + cx) * 0.25;
      poly(ctx, [[x + cx - 11 * s, y + 26], [x + cx + lean * 30, y + 26 - 74 * s], [x + cx + 11 * s, y + 26]],
        d.hero === 'shrine' ? `rgba(150,220,245,${glow})` : `rgba(255,205,120,${glow})`, 'rgba(40,80,100,0.5)', 1.8);
    }
    if (d.hero === 'isle') {
      ctx.strokeStyle = '#6d4c30'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x - 26, y + 24); ctx.lineTo(x - 26, y - 44); ctx.lineTo(x + 26, y - 44); ctx.lineTo(x + 26, y + 24); ctx.stroke();
      const sway = Math.sin(time * 1.6) * 0.16;
      ctx.save(); ctx.translate(x, y - 44); ctx.rotate(sway);
      poly(ctx, [[-13, 26], [-8, 2], [8, 2], [13, 26]], '#d9a441', INK, 1.8);
      circle(ctx, 0, 30, 4.5, '#8a6420');
      ctx.restore();
    }
  }
}

function drawPerson(ctx, x, y, coat, angle, walkPhase, opts = {}) {
  const bob = Math.abs(Math.sin(walkPhase)) * 2.4;
  const legSwing = Math.sin(walkPhase) * 7;
  drawShadow(ctx, x, y + 13, 13);
  ctx.strokeStyle = '#3c4a56'; ctx.lineWidth = 5.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4, y + 2 - bob); ctx.lineTo(x - 4 + legSwing * 0.5, y + 14);
  ctx.moveTo(x + 4, y + 2 - bob); ctx.lineTo(x + 4 - legSwing * 0.5, y + 14);
  ctx.stroke();
  // Coat body, scarf, head and hat: the courier silhouette.
  poly(ctx, [[x - 10, y + 6 - bob], [x - 7, y - 14 - bob], [x + 7, y - 14 - bob], [x + 10, y + 6 - bob]], coat, 'rgba(20,40,50,0.45)', 1.8);
  ctx.strokeStyle = shade(coat, -34); ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 10 - bob); ctx.lineTo(x - 13, y + 2 - bob + legSwing * 0.4);
  ctx.moveTo(x + 8, y - 10 - bob); ctx.lineTo(x + 13, y + 2 - bob - legSwing * 0.4);
  ctx.stroke();
  if (opts.parcel) {
    ctx.fillStyle = '#c99a5b'; ctx.fillRect(x + 7, y - 8 - bob, 15, 13);
    ctx.strokeStyle = '#8a6420'; ctx.lineWidth = 1.6; ctx.strokeRect(x + 7, y - 8 - bob, 15, 13);
    ctx.beginPath(); ctx.moveTo(x + 14.5, y - 8 - bob); ctx.lineTo(x + 14.5, y + 5 - bob); ctx.stroke();
  }
  circle(ctx, x, y - 21 - bob, 8.6, opts.skin || '#f2c79b');
  ellipse(ctx, x, y - 26 - bob, 11.5, 4.6, opts.hat || '#8a5a34');
  poly(ctx, [[x - 7, y - 26 - bob], [x, y - 37 - bob], [x + 7, y - 26 - bob]], opts.hat || '#8a5a34');
  ctx.fillStyle = opts.scarf || '#e85d5d';
  ctx.fillRect(x - 7, y - 15 - bob, 14, 4.6);
  const fx = Math.cos(angle), fy = Math.sin(angle);
  circle(ctx, x + fx * 4.6, y - 20 - bob + fy * 2.4, 1.7, INK);
  if (opts.lantern) {
    const lx = x + 16, ly = y - 2 - bob;
    circle(ctx, lx, ly, 17, 'rgba(255,214,120,0.30)');
    ctx.fillStyle = '#33424e'; ctx.fillRect(lx - 4.4, ly - 6, 8.8, 12);
    circle(ctx, lx, ly, 3.4, '#ffe98a');
  }
}

function drawVehicle(ctx, v, x, y, time, occupied) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(v.angle);
  if (v.kind === 'boat') {
    ellipse(ctx, 0, 8, 38, 13, 'rgba(15,50,70,0.30)');
    poly(ctx, [[-36, -11], [22, -13], [40, 0], [22, 13], [-36, 11], [-28, 0]], '#8a5a34', INK, 2.2);
    poly(ctx, [[-28, -7], [18, -8], [30, 0], [18, 8], [-28, 7]], '#c99a5b');
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, -52); ctx.stroke();
    const billow = Math.sin(time * 2.2) * 4;
    poly(ctx, [[4, -50], [4, -8], [34 + billow, -10]], '#fff6df', 'rgba(90,70,50,0.6)', 1.8);
    poly(ctx, [[0, -50], [0, -12], [-22 - billow, -14]], '#ffe9c4', 'rgba(90,70,50,0.5)', 1.6);
    poly(ctx, [[2, -52], [20, -47], [2, -42]], '#e85d5d', INK, 1.2);
    ctx.fillStyle = '#c94f4f'; ctx.fillRect(-32, -8, 12, 16);
  } else {
    ellipse(ctx, 0, 13, 36, 11, 'rgba(30,45,30,0.30)');
    for (const [wx, wy] of [[-19, -15], [19, -15], [-19, 15], [19, 15]]) {
      circle(ctx, wx, wy, 9.5, '#5d4028'); circle(ctx, wx, wy, 4, '#c99a5b');
    }
    ctx.fillStyle = '#a9743f'; ctx.fillRect(-30, -16, 60, 32);
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(-30, -16, 60, 32);
    ctx.fillStyle = '#c99a5b';
    for (let i = 0; i < 4; i++) ctx.fillRect(-30, -16 + i * 8, 60, 3);
    // Windcart sail + cargo crates.
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-4, -46); ctx.stroke();
    const billow = Math.sin(time * 2.8) * 3.4;
    poly(ctx, [[-2, -44], [-2, -10], [26 + billow, -12]], '#fff6df', 'rgba(90,70,50,0.6)', 1.7);
    ctx.fillStyle = '#8a6420'; ctx.fillRect(-27, -11, 15, 13); ctx.fillRect(-27, 3, 13, 11);
    ctx.strokeStyle = '#5d4028'; ctx.lineWidth = 1.5;
    ctx.strokeRect(-27, -11, 15, 13); ctx.strokeRect(-27, 3, 13, 11);
  }
  ctx.restore();
  if (!occupied) {
    const bob = Math.sin(time * 3) * 3;
    panel(ctx, x - 34, y - 66 + bob, 68, 22, 11, 'rgba(23,48,58,0.82)', PANEL_EDGE);
    text(ctx, v.name, x, y - 55 + bob, FONT.tiny, GOLD, 'center');
  }
}

function drawCreature(ctx, c, x, y, time) {
  const flee = Math.hypot(c.vx, c.vy) > 60;
  const hop = flee ? Math.abs(Math.sin(time * 13 + x * 0.05)) * 5 : 0;
  drawShadow(ctx, x, y + 8, 15);
  ctx.save(); ctx.translate(x, y - hop); ctx.rotate(Math.cos(c.angle) < 0 ? Math.PI : 0);
  const body = c.kind === 'fox' ? '#d97b3c' : '#b08a5f';
  ellipse(ctx, 0, 0, 16, 9.5, body);
  circle(ctx, 15, -7, 7, body);
  poly(ctx, [[11, -12], [13, -20], [17, -12]], body);
  poly(ctx, [[17, -12], [20, -19], [22, -11]], body);
  if (c.kind === 'deer') {
    ctx.strokeStyle = '#7a5c3c'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, -13); ctx.lineTo(10, -24); ctx.moveTo(12, -19); ctx.lineTo(6, -21);
    ctx.moveTo(18, -13); ctx.lineTo(18, -25); ctx.moveTo(18, -20); ctx.lineTo(23, -23);
    ctx.stroke();
    circle(ctx, -6, -3, 2.2, '#fff3df'); circle(ctx, 2, 1, 2.2, '#fff3df');
  } else {
    poly(ctx, [[-14, -2], [-27, -8], [-15, 5]], '#d97b3c');
    poly(ctx, [[-23, -6], [-27, -8], [-19, 2]], '#fff3df');
  }
  ctx.strokeStyle = shade(body, -30); ctx.lineWidth = 3.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 6); ctx.lineTo(-11, 14); ctx.moveTo(10, 6); ctx.lineTo(11, 14);
  ctx.stroke();
  circle(ctx, 18, -8, 1.6, INK);
  ctx.restore();
}

function drawDecor(ctx, d, x, y, state, sun) {
  switch (d.kind) {
    case 'tree': drawTree(ctx, d, x, y, state.time); break;
    case 'pine': drawPine(ctx, d, x, y); break;
    case 'palm': {
      drawShadow(ctx, x, y + 8, 17);
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.lineTo(x + 9, y - 30); ctx.stroke();
      ctx.strokeStyle = '#3e9d5a'; ctx.lineWidth = 4.4;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI * 0.95 + i * 0.42;
        ctx.beginPath(); ctx.moveTo(x + 9, y - 30);
        ctx.lineTo(x + 9 + Math.cos(a) * 27, y - 30 + Math.sin(a) * 19 + 9); ctx.stroke();
      }
      circle(ctx, x + 6, y - 26, 4, '#6d4c30'); circle(ctx, x + 13, y - 25, 4, '#6d4c30');
      break;
    }
    case 'rock':
      drawShadow(ctx, x, y + 7, 17 * d.s);
      poly(ctx, [[x - 16 * d.s, y + 8], [x - 7 * d.s, y - 13 * d.s], [x + 6 * d.s, y - 17 * d.s], [x + 16 * d.s, y + 8]], '#9aa0a8', 'rgba(60,66,74,0.55)', 1.8);
      poly(ctx, [[x - 7 * d.s, y - 13 * d.s], [x + 6 * d.s, y - 17 * d.s], [x + 3 * d.s, y + 8], [x - 8 * d.s, y + 8]], '#b8bec6');
      break;
    case 'flowers':
      for (let i = 0; i < 6; i++) {
        const a = i * 1.7 + d.hue * 9;
        circle(ctx, x + Math.cos(a) * 11, y + Math.sin(a) * 6, 3, ['#ff9ecb', '#fff3a6', '#c9a6ff'][i % 3]);
      }
      break;
    case 'reeds':
      ctx.strokeStyle = '#3e7d5a'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(x + i * 5, y + 8);
        ctx.lineTo(x + i * 6 + Math.sin(state.time * 1.8 + i) * 2, y - 17 - Math.abs(i) * -2); ctx.stroke();
      }
      break;
    case 'house': drawHouse(ctx, d, x, y); break;
    case 'tent':
      drawShadow(ctx, x, y + 16, 30);
      poly(ctx, [[x - 27, y + 17], [x, y - 30], [x + 27, y + 17]], '#8a6a44', 'rgba(50,34,20,0.5)', 2);
      poly(ctx, [[x - 8, y + 17], [x, y - 6], [x + 8, y + 17]], '#4a3520');
      break;
    case 'stall':
      drawShadow(ctx, x, y + 18, 30);
      ctx.fillStyle = '#a9743f'; ctx.fillRect(x - 24, y - 2, 48, 20);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#fff6df' : d.roof;
        poly(ctx, [[x - 28 + i * 11.2, y - 26], [x - 16.8 + i * 11.2, y - 26], [x - 13 + i * 11.2, y - 4], [x - 24 + i * 11.2, y - 4]], ctx.fillStyle);
      }
      circle(ctx, x - 13, y + 5, 5.4, '#e85d5d'); circle(ctx, x, y + 5, 5.4, '#ffb84d'); circle(ctx, x + 13, y + 5, 5.4, '#7be495');
      break;
    case 'lamp': {
      ctx.strokeStyle = '#33424e'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.moveTo(x, y + 12); ctx.lineTo(x, y - 26); ctx.stroke();
      if (sun < 0.32) circle(ctx, x, y - 30, 24, 'rgba(255,214,120,0.26)');
      ctx.fillStyle = '#33424e'; ctx.fillRect(x - 5.4, y - 37, 10.8, 14);
      circle(ctx, x, y - 30, 4, sun < 0.4 ? '#ffe98a' : '#d8e6ea');
      break;
    }
    case 'sign': {
      ctx.fillStyle = '#6d4c30'; ctx.fillRect(x - 2.4, y - 16, 4.8, 30);
      ctx.font = FONT.tiny;
      const w = ctx.measureText(d.label).width + 16;
      panel(ctx, x - w / 2, y - 40, w, 23, 7, 'rgba(109,76,48,0.94)', 'rgba(255,230,180,0.65)');
      text(ctx, d.label, x, y - 28, FONT.tiny, '#fff3d9', 'center');
      break;
    }
    case 'hero': drawHero(ctx, d, x, y, state.time, sun); break;
  }
}

function drawWorld(ctx, state, vw, vh) {
  const world = state.world, p = state.player;
  const cam = {
    x: clamp(state.camera.x - vw / 2, -60, WORLD_PX_W - vw + 60),
    y: clamp(state.camera.y - vh / 2, -60, WORLD_PX_H - vh + 60),
  };
  state._cam = cam;
  drawTerrain(ctx, state, cam, vw, vh);
  drawRoute(ctx, state, cam);

  const sun = sunHeight(state.timeOfDay);
  const visible = (x, y, m = 130) => x > cam.x - m && x < cam.x + vw + m && y > cam.y - m && y < cam.y + vh + m;
  const drawables = [];
  for (const d of world.decor) if (visible(d.x, d.y, 190)) drawables.push({ y: d.y + (d.kind === 'hero' ? 34 : 10), draw: () => drawDecor(ctx, d, d.x - cam.x, d.y - cam.y, state, sun) });
  for (const s of world.shards) {
    if (s.taken || !visible(s.x, s.y)) continue;
    drawables.push({ y: s.y, draw: () => {
      const bob = Math.sin(state.time * 3 + s.id) * 4;
      const x = s.x - cam.x, y = s.y - cam.y + bob;
      circle(ctx, x, y, 19, 'rgba(255,233,138,0.30)');
      poly(ctx, [[x, y - 15], [x + 5, y - 5], [x + 15, y], [x + 5, y + 5], [x, y + 15], [x - 5, y + 5], [x - 15, y], [x - 5, y - 5]], '#ffe98a', '#b8860b', 1.8);
      circle(ctx, x, y, 3.4, '#fff8e7');
    } });
  }
  for (const c of state.creatures) if (visible(c.x, c.y)) drawables.push({ y: c.y + 8, draw: () => drawCreature(ctx, c, c.x - cam.x, c.y - cam.y, state.time) });
  for (const v of state.vehicles) {
    if (!visible(v.x, v.y, 170)) continue;
    drawables.push({ y: v.y + 12, draw: () => drawVehicle(ctx, v, v.x - cam.x, v.y - cam.y, state.time, p.vehicleId === v.id || dist(v.x, v.y, p.x, p.y) > 200) });
  }
  for (const npc of state.npcs) {
    if (!visible(npc.x, npc.y)) continue;
    drawables.push({ y: npc.y + 12, draw: () => {
      drawPerson(ctx, npc.x - cam.x, npc.y - cam.y, npc.coat, npc.angle, npc.walkPhase, { hat: '#5d6d8a', scarf: '#f3e5c3' });
      if (dist(npc.x, npc.y, state.player.x, state.player.y) < 190) text(ctx, npc.name, npc.x - cam.x, npc.y - cam.y - 46, FONT.tiny, 'rgba(255,248,231,0.92)', 'center');
    } });
  }
  drawables.push({ y: p.y + 13, draw: () => {
    if (p.mode === 'foot') {
      drawPerson(ctx, p.x - cam.x, p.y - cam.y, '#1f7a8c', p.angle, p.walkPhase, {
        hat: '#c9862f', scarf: '#e85d5d', parcel: state.carrying, lantern: sun < 0.32,
      });
    } else {
      // Rider seated in the vehicle: head, coat and scarf above the hull/cart.
      const x = p.x - cam.x, y = p.y - cam.y;
      circle(ctx, x, y - 17, 9, '#f2c79b');
      ellipse(ctx, x, y - 22, 12, 4.8, '#c9862f');
      poly(ctx, [[x - 7, y - 22], [x, y - 34], [x + 7, y - 22]], '#c9862f');
      ctx.fillStyle = '#e85d5d'; ctx.fillRect(x - 7, y - 11, 14, 4.6);
      poly(ctx, [[x - 10, y + 2], [x - 7, y - 9], [x + 7, y - 9], [x + 10, y + 2]], '#1f7a8c');
      if (state.carrying) { ctx.fillStyle = '#c99a5b'; ctx.fillRect(x + 8, y - 6, 14, 12); ctx.strokeStyle = '#8a6420'; ctx.strokeRect(x + 8, y - 6, 14, 12); }
    }
    // Name plate so the character is unmistakable in screenshots.
    panel(ctx, p.x - cam.x - 42, p.y - cam.y - 74, 84, 22, 11, 'rgba(15,34,42,0.78)', PANEL_EDGE);
    text(ctx, 'You · Courier', p.x - cam.x, p.y - cam.y - 63, FONT.tiny, GOLD, 'center');
  } });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  drawObjectiveMarker(ctx, state, cam);

  // Particles (wake, confetti, sparkle bursts).
  for (const pt of state.particles) {
    const alpha = clamp(1 - pt.age / pt.life, 0, 1);
    ctx.globalAlpha = alpha * (pt.wake ? 0.42 : 0.95);
    circle(ctx, pt.x - cam.x, pt.y - cam.y, Math.max(0.6, pt.size * (pt.wake ? 1 + pt.age : 1)), pt.color);
  }
  ctx.globalAlpha = 1;

  // Birds crossing the sky.
  ctx.strokeStyle = 'rgba(23,48,58,0.75)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (const b of state.birds) {
    const x = b.x - cam.x, y = b.y - cam.y;
    if (x < -40 || x > vw + 40 || y < -40 || y > vh + 40) continue;
    const flap = Math.sin(b.phase) * 5;
    ctx.beginPath();
    ctx.moveTo(x - 11, y + flap); ctx.lineTo(x, y); ctx.lineTo(x + 11, y + flap);
    ctx.stroke();
  }

  drawAtmosphere(ctx, state, vw, vh, sun);
  return cam;
}

function drawAtmosphere(ctx, state, vw, vh, sun) {
  const t = state.timeOfDay;
  // Cloud shadows drifting over the land.
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 373 + state.time * (9 + i * 2.4)) % (vw + 520)) - 260;
    const cy = 70 + ((i * 197) % Math.max(1, vh - 140));
    ellipse(ctx, cx, cy, 150 + i * 22, 44 + i * 7, 'rgba(30,55,60,0.10)');
  }
  if (sun < 0.05) { // night
    ctx.fillStyle = `rgba(12,22,58,${clamp((0.05 - sun) * 0.9, 0, 0.46).toFixed(3)})`;
    ctx.fillRect(0, 0, vw, vh);
    for (let i = 0; i < 70; i++) {
      const x = hash2(i, 7, 5) * vw, y = hash2(i, 13, 5) * vh * 0.7;
      circle(ctx, x, y, 1.3, `rgba(255,255,240,${0.35 + 0.4 * Math.abs(Math.sin(state.time + i))})`);
    }
    circle(ctx, vw - 92, 74, 24, '#f4f0dc'); circle(ctx, vw - 102, 66, 21, 'rgba(12,22,58,0.88)');
  } else if (sun < 0.42) { // dawn / dusk gold wash
    const warm = (0.42 - sun) * 0.5;
    ctx.fillStyle = `rgba(255,140,60,${warm.toFixed(3)})`;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (sun < 0.34) { // fireflies at dusk
    for (let i = 0; i < 26; i++) {
      const x = hash2(i, 31, 9) * vw + Math.sin(state.time * 0.9 + i * 2.1) * 22;
      const y = vh * 0.35 + hash2(i, 37, 9) * vh * 0.6 + Math.cos(state.time * 1.2 + i) * 14;
      circle(ctx, x, y, 2.4, `rgba(255,240,150,${0.35 + 0.45 * Math.abs(Math.sin(state.time * 2 + i * 1.7))})`);
    }
  }
  if (state.rain > 0.03) {
    ctx.strokeStyle = `rgba(190,225,250,${(state.rain * 0.55).toFixed(3)})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const x = (hash2(i, 41, 3) * (vw + 200) + state.time * 130) % (vw + 200) - 100;
      const y = (hash2(i, 43, 3) * vh + state.time * 560) % vh;
      ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 17);
    }
    ctx.stroke();
    ctx.fillStyle = `rgba(70,95,115,${(state.rain * 0.16).toFixed(3)})`;
    ctx.fillRect(0, 0, vw, vh);
  }
  // Soft vignette.
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(10,26,34,0.07)';
    ctx.fillRect(0, i * 9, vw, 9); ctx.fillRect(0, vh - (i + 1) * 9, vw, 9);
    ctx.fillRect(i * 9, 0, 9, vh); ctx.fillRect(vw - (i + 1) * 9, 0, 9, vh);
  }
  void t;
}

function drawMinimap(ctx, state, x, y, w, h, opts = {}) {
  const world = state.world;
  panel(ctx, x - 7, y - 7, w + 14, h + 14, 14, opts.parchment ? 'rgba(243,229,195,0.97)' : PANEL, PANEL_EDGE);
  const sx = w / WORLD_W, sy = h / WORLD_H;
  for (let ty = 0; ty < WORLD_H; ty += opts.step || 2) {
    for (const run of world.minimapRuns[ty]) {
      ctx.fillStyle = run.color;
      ctx.fillRect(x + run.x * sx, y + ty * sy, run.w * sx + 0.6, sy * (opts.step || 2) + 0.6);
    }
  }
  // Gold quest route on the map.
  if (state.route.length > 1) {
    for (const [rw, rc] of [[(opts.routeWidth || 2.2) + 2.4, 'rgba(23,48,58,0.65)'], [opts.routeWidth || 2.2, '#e8a81c']]) {
    ctx.strokeStyle = rc; ctx.lineWidth = rw; ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = -state.time * 12;
    ctx.beginPath();
    const pts = [{ x: state.player.x, y: state.player.y }, ...state.route];
    pts.forEach((p, i) => {
      const mx = x + (p.x / TILE) * sx, my = y + (p.y / TILE) * sy;
      i === 0 ? ctx.moveTo(mx, my) : ctx.lineTo(mx, my);
    });
    ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const lm of world.landmarks) {
    const mx = x + lm.tx * sx, my = y + lm.ty * sy;
    const found = state.discovered.has(lm.id);
    circle(ctx, mx, my, opts.landmarkR || 4.4, found ? GOLD : 'rgba(255,248,231,0.75)');
    circle(ctx, mx, my, (opts.landmarkR || 4.4) * 0.45, INK);
    if (opts.labels) {
      const rightSide = mx > x + w * 0.8;
      ctx.font = opts.labelFont || FONT.small;
      const tw = ctx.measureText(lm.name).width;
      const lx = rightSide ? mx - 11 - tw : mx + 11;
      panel(ctx, lx - 5, my - 11, tw + 10, 22, 8, 'rgba(243,229,195,0.82)', 'rgba(138,100,32,0.35)');
      text(ctx, lm.name, lx, my, opts.labelFont || FONT.small, INK, 'left');
    }
  }
  const obj = objective(state);
  if (obj) {
    const mx = x + (obj.x / TILE) * sx, my = y + (obj.y / TILE) * sy;
    const pulse = 7 + Math.sin(state.time * 4) * 2.4;
    ctx.strokeStyle = '#e85d5d'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(mx, my, pulse, 0, Math.PI * 2); ctx.stroke();
  }
  // Player arrow.
  const px = x + (state.player.x / TILE) * sx, py = y + (state.player.y / TILE) * sy;
  ctx.save(); ctx.translate(px, py); ctx.rotate(state.player.angle);
  poly(ctx, [[10, 0], [-7, -6], [-3.4, 0], [-7, 6]], '#ffffff', INK, 1.8);
  ctx.restore();
  if (opts.title) text(ctx, opts.title, x + w / 2, y - 20, FONT.h2, opts.parchment ? INK : GOLD, 'center');
}

function drawQuestCard(ctx, state, x, y) {
  const q = currentQuest(state), obj = objective(state);
  panel(ctx, x, y, 336, q ? 118 : 92, 16);
  text(ctx, q ? `QUEST ${state.questIndex + 1} OF 8` : 'FREE ROAM', x + 16, y + 20, FONT.tiny, GOLD);
  if (!q) {
    wrapText(ctx, 'Every page delivered. Sail, ride and explore — 12 starshards still hide in the realm.', x + 16, y + 46, 304, 19, FONT.body, '#fff8e7');
  } else {
    const from = state.world.landmarks.find((l) => l.id === q.from);
    const to = state.world.landmarks.find((l) => l.id === q.to);
    text(ctx, q.item, x + 16, y + 46, FONT.h2, '#fff8e7');
    text(ctx, state.carrying ? `${from.name}  →  ${to.name}` : `Collect in ${from.name}  →  deliver to ${to.name}`, x + 16, y + 70, FONT.small, '#cfe3ea');
    const metres = Math.round(dist(state.player.x, state.player.y, obj.x, obj.y) / TILE * 10);
    text(ctx, `${state.carrying ? 'Deliver' : 'Collect'} · ${metres} m · reward ${q.reward} coins`, x + 16, y + 94, FONT.small, GOLD);
  }
  for (let i = 0; i < 8; i++) {
    circle(ctx, x + 252 + (i % 4) * 20, y + 18 + Math.floor(i / 4) * 18, 6.4, i < state.questIndex ? '#7be495' : i === state.questIndex ? GOLD : 'rgba(255,248,231,0.28)');
  }
}

function drawCompass(ctx, state, cx, y) {
  panel(ctx, cx - 150, y, 300, 34, 17);
  const bearing = Math.atan2(Math.sin(state.player.angle), Math.cos(state.player.angle));
  const dirs = [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]];
  for (const [label, ang] of dirs) {
    let rel = ang - bearing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) > 1.25) continue;
    text(ctx, label, cx + rel * 112, y + 17, FONT.small, label === 'N' ? '#ff9e8a' : '#fff8e7', 'center');
  }
  const obj = objective(state);
  if (obj) {
    let rel = Math.atan2(obj.y - state.player.y, obj.x - state.player.x) - bearing;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const mx = cx + clamp(rel, -1.25, 1.25) * 112;
    poly(ctx, [[mx, y + 7], [mx + 7, y + 17], [mx, y + 27], [mx - 7, y + 17]], GOLD, INK, 1.4);
  }
  poly(ctx, [[cx, y + 3], [cx + 6, y + 12], [cx - 6, y + 12]], '#ffffff');
}

function drawHud(ctx, state, vw, vh) {
  drawQuestCard(ctx, state, 18, 18);
  drawCompass(ctx, state, vw / 2, 16);
  const mapW = 220, mapH = 160;
  drawMinimap(ctx, state, vw - mapW - 18, 34, mapW, mapH, { step: 2 });
  text(ctx, 'TIDEBOUND ATLAS · M = full map', vw - mapW / 2 - 18, 22, FONT.tiny, GOLD, 'center');

  const sun = sunHeight(state.timeOfDay);
  const phase = sun > 0.45 ? 'Day' : sun > 0.08 ? 'Golden' : sun > -0.18 ? 'Dusk' : 'Night';
  panel(ctx, vw - 310, 210, 292, 44, 13);
  circle(ctx, vw - 288, 232, 9, GOLD); text(ctx, `${state.coins}`, vw - 272, 232, FONT.body, '#fff8e7');
  text(ctx, `★ ${state.shards}/12`, vw - 208, 232, FONT.body, GOLD);
  text(ctx, `${clockLabel(state.timeOfDay)} ${phase}`, vw - 122, 232, FONT.small, '#cfe3ea', 'center');
  text(ctx, state.weather === 'rain' ? 'Rain' : state.weather === 'breeze' ? 'Breeze' : 'Clear', vw - 46, 232, FONT.small, '#cfe3ea', 'center');

  // Bottom-left: stamina, travel mode, discoveries.
  panel(ctx, 18, vh - 76, 288, 58, 14);
  text(ctx, state.player.mode === 'boat' ? 'Sailing the skiff' : state.player.mode === 'cart' ? 'Riding the windcart' : 'On foot', 34, vh - 58, FONT.body, '#fff8e7');
  text(ctx, `${state.discovered.size}/8 landmarks found`, 34, vh - 36, FONT.small, '#cfe3ea');
  roundRectPath(ctx, 196, vh - 66, 92, 12, 6); ctx.fillStyle = 'rgba(255,248,231,0.22)'; ctx.fill();
  roundRectPath(ctx, 196, vh - 66, 92 * clamp(state.player.stamina, 0, 1), 12, 6); ctx.fillStyle = '#7be495'; ctx.fill();
  text(ctx, 'stamina', 242, vh - 40, FONT.tiny, '#cfe3ea', 'center');

  panel(ctx, vw - 330, vh - 52, 312, 34, 12);
  text(ctx, 'WASD move · E interact · F vehicle · M map · H help', vw - 174, vh - 35, FONT.tiny, '#e8f2f5', 'center');

  if (state.prompt) {
    ctx.font = FONT.body;
    const w = ctx.measureText(state.prompt.text).width + 74;
    panel(ctx, vw / 2 - w / 2, vh - 104, w, 40, 20, 'rgba(23,48,58,0.92)', GOLD);
    circle(ctx, vw / 2 - w / 2 + 24, vh - 84, 13, GOLD);
    text(ctx, state.prompt.key, vw / 2 - w / 2 + 24, vh - 84, FONT.body, INK, 'center');
    text(ctx, state.prompt.text, vw / 2 - w / 2 + 46, vh - 84, FONT.body, '#fff8e7');
  }
  if (state.toast) {
    ctx.font = FONT.body;
    const w = Math.min(vw - 80, ctx.measureText(state.toast.text).width + 44);
    panel(ctx, vw / 2 - w / 2, vh - 152, w, 38, 19, 'rgba(243,229,195,0.96)', 'rgba(138,100,32,0.7)');
    text(ctx, state.toast.text, vw / 2, vh - 133, FONT.body, INK, 'center');
  }
  if (state.banner) {
    ctx.font = FONT.h1;
    const w = Math.max(430, ctx.measureText(state.banner.title).width + 70);
    panel(ctx, vw / 2 - w / 2, 62, w, 98, 18, 'rgba(15,34,42,0.90)', GOLD);
    text(ctx, state.banner.title, vw / 2, 94, FONT.h1, GOLD, 'center');
    wrapText(ctx, state.banner.sub, vw / 2, 124, w - 44, 19, FONT.small, '#fff8e7', 'center');
  }

  // Off-screen objective arrow at the screen edge.
  const obj = objective(state), cam = state._cam;
  if (obj && cam) {
    const ox = obj.x - cam.x, oy = obj.y - cam.y;
    if (ox < 30 || ox > vw - 30 || oy < 30 || oy > vh - 30) {
      const cx = vw / 2, cy = vh / 2;
      const ang = Math.atan2(oy - cy, ox - cx);
      const ex = clamp(ox, 52, vw - 52), ey = clamp(oy, 150, vh - 120);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
      poly(ctx, [[20, 0], [-8, -13], [-2, 0], [-8, 13]], GOLD, INK, 2);
      ctx.restore();
      const metres = Math.round(dist(state.player.x, state.player.y, obj.x, obj.y) / TILE * 10);
      text(ctx, `${obj.landmark.name} · ${metres} m`, clamp(ex, 96, vw - 96), ey + 28, FONT.tiny, GOLD, 'center');
    }
  }
}

function drawMapScreen(ctx, state, vw, vh) {
  ctx.fillStyle = 'rgba(10,24,32,0.72)'; ctx.fillRect(0, 0, vw, vh);
  const w = 880, h = 640, x = (vw - w) / 2, y = (vh - h) / 2;
  panel(ctx, x, y, w, h, 22, 'rgba(243,229,195,0.98)', 'rgba(138,100,32,0.85)');
  text(ctx, 'THE TIDEBOUND ATLAS', vw / 2, y + 36, FONT.h1, INK, 'center');
  text(ctx, 'Eight landmarks · dirt roads & bridges · one gold courier route', vw / 2, y + 64, FONT.small, '#6d5a38', 'center');
  drawMinimap(ctx, state, x + 46, y + 92, 660, 480, {
    step: 1, parchment: true, labels: true, landmarkR: 7, routeWidth: 3.4, labelFont: FONT.small,
  });
  const lx = x + 730;
  text(ctx, 'LEGEND', lx, y + 108, FONT.h2, INK);
  const legend = [
    ['#ffd76a', 'Landmark'], ['#e85d5d', 'Quest objective'], ['#ffffff', 'You'],
    ['#d9bd8a', 'Road'], ['#2b7fa8', 'Lake & sea'], ['#3e7d46', 'Forest'],
    ['#8a8d94', 'High rock'], ['#eef3f6', 'Snow'],
  ];
  legend.forEach(([color, label], i) => {
    circle(ctx, lx + 9, y + 140 + i * 30, 8, color);
    ctx.strokeStyle = 'rgba(60,45,25,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(lx + 9, y + 140 + i * 30, 8, 0, Math.PI * 2); ctx.stroke();
    text(ctx, label, lx + 26, y + 140 + i * 30, FONT.small, INK);
  });
  const q = currentQuest(state);
  wrapText(ctx, q
    ? `Quest ${state.questIndex + 1}/8: ${state.carrying ? 'deliver' : 'collect'} ${q.item}. Click the map to plot a waypoint; Q returns to the quest route.`
    : 'Atlas complete — click anywhere to plot a waypoint and roam free.',
  lx, y + 402, 132, 19, FONT.small, '#5d4a2c');
  text(ctx, 'M / Esc — close map', vw / 2, y + h - 28, FONT.body, INK, 'center');
}

function drawTitle(ctx, state, vw, vh) {
  ctx.fillStyle = 'rgba(10,28,40,0.42)'; ctx.fillRect(0, 0, vw, vh);
  ctx.fillStyle = 'rgba(10,28,40,0.55)'; ctx.fillRect(0, 0, vw, 250);
  ctx.fillStyle = 'rgba(10,28,40,0.62)'; ctx.fillRect(0, vh - 190, vw, 190);
  text(ctx, 'TIDEBOUND ATLAS', vw / 2, 92, FONT.title, '#fff3d9', 'center');
  text(ctx, 'An open-world courier adventure across one small, living realm', vw / 2, 142, 'italic 600 21px Georgia, serif', GOLD, 'center');
  const chips = ['8 landmarks', 'Foot · windcart · skiff', '8 delivery quests', 'Day, dusk & rain', '12 starshards'];
  let chipX = vw / 2 - 430;
  ctx.font = FONT.small;
  for (const chip of chips) {
    const w = ctx.measureText(chip).width + 30;
    panel(ctx, chipX, 176, w, 34, 17, 'rgba(15,34,42,0.85)', PANEL_EDGE);
    text(ctx, chip, chipX + w / 2, 193, FONT.small, '#fff8e7', 'center');
    chipX += w + 14;
  }
  const pulse = 0.72 + Math.sin(state.time * 3.4) * 0.28;
  ctx.globalAlpha = pulse;
  panel(ctx, vw / 2 - 210, vh - 162, 420, 54, 27, 'rgba(201,134,47,0.96)', GOLD);
  text(ctx, 'CLICK OR PRESS ENTER TO EXPLORE', vw / 2, vh - 135, FONT.body, '#fff8e7', 'center');
  ctx.globalAlpha = 1;
  text(ctx, 'WASD / arrows move · mouse aims & plots waypoints · E interact · F ride vehicle · M atlas map · Shift sprint · Space dash',
    vw / 2, vh - 82, FONT.small, '#e8f2f5', 'center');
  text(ctx, 'Deliver the eight pages of the Pearl Atlas, from Brinewick Village to Frostcap Shrine and home again.',
    vw / 2, vh - 54, FONT.small, '#cfe3ea', 'center');
  text(ctx, 'Original game, art and music, built with an AI agent for make.fun', vw / 2, vh - 26, FONT.tiny, 'rgba(232,242,245,0.75)', 'center');
}

function drawOverlay(ctx, state, vw, vh, kind) {
  ctx.fillStyle = 'rgba(10,24,32,0.68)'; ctx.fillRect(0, 0, vw, vh);
  const w = 620, h = kind === 'help' ? 520 : 300, x = (vw - w) / 2, y = (vh - h) / 2;
  panel(ctx, x, y, w, h, 22);
  text(ctx, kind === 'help' ? 'HOW TO PLAY' : 'PAUSED', vw / 2, y + 48, FONT.h1, GOLD, 'center');
  if (kind === 'help') {
    const rows = [
      ['WASD / arrows', 'Walk, drive the windcart, sail the skiff'],
      ['Mouse', 'Aim your lantern · click to plot a waypoint'],
      ['E', 'Collect & deliver quest items, talk to villagers'],
      ['F', 'Ride / step off a windcart or skiff'],
      ['M', 'Open the full Tidebound Atlas map'],
      ['Q', 'Route back to the quest objective'],
      ['Shift / Space', 'Sprint (stamina) / dash'],
      ['P or Esc', 'Pause · N toggles sound'],
    ];
    rows.forEach(([key, desc], i) => {
      text(ctx, key, x + 52, y + 104 + i * 38, FONT.body, GOLD);
      text(ctx, desc, x + 216, y + 104 + i * 38, FONT.body, '#fff8e7');
    });
    wrapText(ctx, 'Follow the gold route. Roads are fastest by cart, the lake only by skiff. Find all 8 landmarks and 12 starshards.',
      x + 52, y + 424, w - 104, 21, FONT.small, '#cfe3ea');
  } else {
    text(ctx, 'The realm waits for you, courier.', vw / 2, y + 112, FONT.body, '#fff8e7', 'center');
    text(ctx, `Quests ${state.questIndex}/8 · Coins ${state.coins} · Starshards ${state.shards}/12 · Landmarks ${state.discovered.size}/8`,
      vw / 2, y + 152, FONT.body, GOLD, 'center');
    text(ctx, 'P or Esc — resume · H — help', vw / 2, y + 214, FONT.small, '#cfe3ea', 'center');
  }
}

export function render(ctx, state, vw = 1280, vh = 720) {
  drawWorld(ctx, state, vw, vh);
  if (state.screen === 'title') { drawTitle(ctx, state, vw, vh); return; }
  if (state.screen === 'map') { drawMapScreen(ctx, state, vw, vh); return; }
  drawHud(ctx, state, vw, vh);
  if (state.screen === 'pause') drawOverlay(ctx, state, vw, vh, 'pause');
  if (state.screen === 'help') drawOverlay(ctx, state, vw, vh, 'help');
}
